import { ScoreError, asScoreError, type ScoreErrorGroup } from './scoreError'
import { z } from 'zod'
import { ScoreMeasureSchema, ScoreDataSchema, type ScoreData } from '../schemas/scoreData'
import { MAX_PLAYBACK_BPM, MIN_PLAYBACK_BPM } from '../audio/playbackTempo'
import { PIANO_AUDIO_FILE, PIANO_AUDIO_TYPE, type ReferenceAudio } from '../audio/referenceAudio'
import { parseChord } from '../score-editing/markings'
import {
  applyScoreEdits, createScoreDocument, type CreateScoreDocumentInput, type OpenedScoreDocument,
  type ScoreEdits, type ScoreView,
} from './scoreDocument'

export const MAX_SCORE_FILE_MB = 40
export const MAX_SCORE_FILE_BYTES = MAX_SCORE_FILE_MB * 1024 * 1024
const AUDIO_PREFIX = `data:${PIANO_AUDIO_TYPE};base64,`
const FILE_VERSION = 1

export type ExportScore = (draft: ScoreEdits | null, view: ScoreView) => Promise<void>
export type ScoreWithAudio = OpenedScoreDocument & { audio: Blob | null }
type ScoreEntry = { id: string, title: string }
type DecodeDuration = (bytes: ArrayBuffer) => Promise<number>

const notation = ScoreDataSchema.shape.version.shape
const measure = ScoreMeasureSchema.shape
const editedBar = z.strictObject({
  staves: measure.staves,
  chords: measure.chords.unwrap().refine(chords => chords.every(chord => !!parseChord(chord.symbol))),
})
const savedEdits = z.strictObject({
  tempo: z.number().int().min(MIN_PLAYBACK_BPM).max(MAX_PLAYBACK_BPM).optional(),
  keySignature: notation.keySignature,
  pedalIntervals: notation.pedalIntervals,
  playbackStartBeat: notation.playbackStartBeat,
  bars: z.record(z.string().regex(/^(0|[1-9]\d*)$/), editedBar).optional(),
  lyrics: z.array(measure.lyrics).optional(),
  reviewed: z.array(z.string()).optional(),
})
const scoreFile = z.strictObject({
  schemaVersion: z.literal(FILE_VERSION),
  title: ScoreDataSchema.shape.title,
  source: ScoreDataSchema,
  edits: savedEdits,
  draft: savedEdits.extend({ title: ScoreDataSchema.shape.title.optional() }).nullable(),
  view: z.strictObject({ transposeOffset: z.number().int().min(-12).max(12) }),
})

export async function exportScoreFile(input: ScoreWithAudio): Promise<File> {
  const { document: { title, edits, draft, view }, source, audio } = input
  if (!source.referenceAudio || !audio?.size) throw new ScoreError('invalidAudio')
  const signature = await audio.slice(0, 4).text()
  if (signature === 'RIFF' || signature === 'RF64') throw new ScoreError('legacyAudio')
  checkSize(4 * Math.ceil(audio.size / 3))
  const bytes = new Uint8Array(await audio.arrayBuffer())
  const duration = flacDuration(bytes)
  checkTiming(source.referenceAudio, duration)
  const src = AUDIO_PREFIX + encodeAudio(bytes)
  const data = validateScore({
    schemaVersion: FILE_VERSION, title, edits, draft, view,
    source: { ...source, referenceAudio: { ...source.referenceAudio, src } },
  })
  const filename = (draft?.title || title).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 70)
  const file = new File([JSON.stringify(data)], filename + '.score.json', { type: 'application/json' })
  checkSize(file.size)
  return file
}

export async function exportLibraryFile(
  entries: ScoreEntry[], load: (entry: ScoreEntry) => Promise<ScoreWithAudio>,
): Promise<File> {
  if (!entries.length) throw new ScoreError('empty')
  const parts: BlobPart[] = [`{"schemaVersion":${FILE_VERSION},"scores":[`]
  const issues = new Map<string, ScoreErrorGroup>()
  for (const entry of entries) {
    try {
      const file = await exportScoreFile(await load(entry))
      if (parts.length > 1) parts.push(',')
      parts.push(file)
    } catch (cause) {
      const { code, params } = asScoreError(cause, 'read')
      const group = issues.get(code) ?? { code, params, titles: [] }
      group.titles.push(entry.title)
      issues.set(code, group)
    }
  }
  if (issues.size) throw new ScoreError('export', { groups: [...issues.values()] })
  parts.push(']}')
  return new File(parts, 'Scores.library.json', { type: 'application/json' })
}

const libraryFile = z.strictObject({ schemaVersion: z.literal(FILE_VERSION), scores: z.array(z.unknown()).min(1) })

export async function importScoreFile(file: File, decode: DecodeDuration = decodeDuration): Promise<CreateScoreDocumentInput[]> {
  let data: unknown
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new ScoreError('invalidScore')
  }
  if (!data || typeof data !== 'object' || !('scores' in data)) {
    checkSize(file.size)
    return [await restoreScore(data, decode)]
  }
  const library = libraryFile.safeParse(data)
  if (!library.success) throw new ScoreError('invalidScore')
  const batch: CreateScoreDocumentInput[] = []
  for (const [index, item] of library.data.scores.entries()) {
    try {
      if (file.size > MAX_SCORE_FILE_BYTES) checkSize(new Blob([JSON.stringify(item)]).size)
      batch.push(await restoreScore(item, decode))
    } catch (cause) {
      const { code, params } = asScoreError(cause, 'invalidScore')
      throw new ScoreError(code, { params, entry: index + 1 })
    }
  }
  return batch
}

async function restoreScore(data: unknown, decode: DecodeDuration): Promise<CreateScoreDocumentInput> {
  const { title, source, edits, draft, view } = validateScore(data)
  const reference = source.referenceAudio
  if (!reference?.src.startsWith(AUDIO_PREFIX)) throw new ScoreError('invalidAudio')
  const audio = await restoreAudio(reference, decode)
  reference.src = PIANO_AUDIO_FILE
  const document = createScoreDocument({ id: crypto.randomUUID(), title, now: new Date() })
  return { document: { ...document, edits, draft, view }, source, audio }
}

function checkSize(size: number): void {
  if (size > MAX_SCORE_FILE_BYTES) throw new ScoreError('tooLarge', { params: { size: MAX_SCORE_FILE_MB } })
}

function validateScore(value: unknown): z.infer<typeof scoreFile> {
  if (value && typeof value === 'object' && 'schemaVersion' in value && value.schemaVersion !== FILE_VERSION) {
    throw new ScoreError('version')
  }
  const parsed = scoreFile.safeParse(value)
  if (!parsed.success) throw new ScoreError('invalidScore')
  const { source, edits, draft } = parsed.data
  const reference = source.referenceAudio
  if (!reference || reference.beatSeconds.at(-1)! < reference.scoreStartSeconds ||
      reference.beatSeconds.some((time, i, beats) => i > 0 && time <= beats[i - 1]!)) throw new ScoreError('invalidAudio')
  const suggestions = source.version.suggestions ?? []
  const ids = new Set(suggestions.map(issue => issue.id))
  const length = source.version.measures.length * 4
  if (ids.size !== suggestions.length || suggestions.some(issue =>
    issue.at >= length || (issue.kind === 'pedal' && (issue.end > length || issue.end <= issue.start)))) {
    throw new ScoreError('invalidScore')
  }
  validateTimeline(source)
  const saved = validateEdits(source, edits, ids)
  if (draft) validateEdits(saved, draft, ids)
  return parsed.data
}

function validateEdits(base: ScoreData, edits: ScoreEdits, ids: Set<string>): ScoreData {
  const count = base.version.measures.length
  if ((edits.lyrics && edits.lyrics.length !== count) ||
      Object.keys(edits.bars ?? {}).some(index => Number(index) >= count) ||
      edits.reviewed?.some(id => !ids.has(id))) throw new ScoreError('invalidScore')
  const updated = applyScoreEdits(base, edits)
  validateTimeline(updated)
  return updated
}

function validateTimeline({ version }: ScoreData): void {
  const length = version.measures.length * 4
  if (version.measures.some((bar, i) => bar.index !== i + 1 || bar.staves[0]?.id === bar.staves[1]?.id) ||
      (version.playbackStartBeat ?? 0) >= length ||
      version.pedalIntervals?.some((interval, i, pedals) =>
        interval.endBeatOffset > length || interval.startBeatOffset < (pedals[i - 1]?.endBeatOffset ?? 0))) {
    throw new ScoreError('invalidScore')
  }
}

// Align chunks to three bytes so only the last Base64 block needs padding.
function encodeAudio(bytes: Uint8Array): string {
  const chunks: string[] = []
  const size = 3 * 8192
  for (let i = 0; i < bytes.length; i += size) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + size))))
  }
  return chunks.join('')
}

function flacDuration(bytes: Uint8Array): number {
  // FLAC starts with fLaC and a 34-byte STREAMINFO block (RFC 9639 §8.2).
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length <= 42 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'fLaC' ||
      (header.getUint32(4) & 0x7fffffff) !== 34) throw new ScoreError('invalidAudio')
  // The packed field contains the sample rate, channels, bit depth and 36-bit sample count.
  const format = header.getUint32(18)
  const sampleRate = format >>> 12
  const bits = ((format >>> 4) & 31) + 1
  const samples = (format & 15) * 2 ** 32 + header.getUint32(22)
  if (!sampleRate || !samples || bits !== 16) throw new ScoreError('invalidAudio')
  return samples / sampleRate
}

function checkTiming(reference: ReferenceAudio, seconds: number): void {
  const lastBeat = reference.beatSeconds.at(-1)!
  if (reference.scoreStartSeconds >= seconds || (reference.firstNoteSeconds ?? 0) >= seconds ||
      lastBeat < 0 || lastBeat > seconds + 0.05) throw new ScoreError('invalidAudio')
}

async function decodeDuration(bytes: ArrayBuffer): Promise<number> {
  const context = new OfflineAudioContext(1, 1, 44100)
  return (await context.decodeAudioData(bytes)).duration
}

async function verifyDuration(buffer: ArrayBuffer, expected: number, decode: DecodeDuration): Promise<void> {
  const seconds = await decode(buffer).catch(() => NaN)
  if (!Number.isFinite(seconds) || Math.abs(seconds - expected) > 0.001) throw new ScoreError('invalidAudio')
}

async function restoreAudio(reference: ReferenceAudio, decode: DecodeDuration): Promise<Blob> {
  try {
    const binary = atob(reference.src.slice(AUDIO_PREFIX.length))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const expected = flacDuration(bytes)
    checkTiming(reference, expected)
    // decodeAudioData takes ownership of the buffer. Keep the FLAC for playback.
    const audio = new Blob([bytes], { type: PIANO_AUDIO_TYPE })
    await verifyDuration(bytes.buffer, expected, decode)
    return audio
  } catch {
    throw new ScoreError('invalidAudio')
  }
}
