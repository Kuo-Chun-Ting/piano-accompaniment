import { chroma, namesForSignature, noteValue, pitchToMidi } from '../arrangement/pitch'
import type { ScoreVersion } from '../arrangement/types'
import { parseChord, readChords } from '../score-editing/markings'
import { noteSpans, type NoteSpan } from '../score-editing/notes'
import type { PitchEnergyFile } from './onsetCleaning'
import type { ReviewAttack } from './reviewAttack'
import { SCORE_CELLS_PER_BEAT } from './scoreTimeline'

export type Harmony = {
  at: number
  end?: number
  symbol: string
  tones: number[]
  inferred?: true
}

export type PitchReview = {
  at: number
  midi: number
  chord: string
  candidates: number[]
}

const intervals: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8],
  sus2: [0, 2, 7], sus4: [0, 5, 7], '5': [0, 7],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], mMaj7: [0, 3, 7, 11],
  '7sus4': [0, 5, 7, 10], '7sus2': [0, 2, 7, 10],
  add9: [0, 4, 7, 2], '9': [0, 4, 7, 10, 2], maj9: [0, 4, 7, 11, 2], m9: [0, 3, 7, 10, 2],
}
const inferredQualities = ['', 'm', '7', 'maj7', 'm7', 'sus4', 'sus2', '7sus4', '7sus2', 'add9']
const scale = [0, 2, 4, 5, 7, 9, 11]
const ATTACK_WINDOW_SECONDS = 0.09

export function scoreHarmony(version: ScoreVersion): Harmony[] {
  const labels = version.measures.flatMap((bar, index) => readChords(bar).map(chord =>
    ({ at: index * 4 + chord.startBeat - 1, symbol: chord.symbol }))).sort((a, b) => a.at - b.at)
  if (!labels.length) return inferHarmony(version)
  return labels.flatMap(({ at, symbol }, i) => {
    if (labels[i - 1]?.at === at || labels[i + 1]?.at === at) return []
    const name = parseChord(symbol)
    const tones = name && chordTones(name)
    const end = labels[i + 1]?.at ?? version.measures.length * 4
    return name && tones ? [{ at, end, symbol: name, tones }] : []
  })
}

function chordTones(symbol: string): number[] | undefined {
  const [, root, suffix, bass] = /^([A-G][b#]?)([^/]*)(?:\/(.+))?$/.exec(symbol)!
  const quality = suffix!.replace(/^M/, 'maj').replace(/^maj$/, '')
    .replace(/^(min|-)/, 'm').replace(/^°/, 'dim').replace(/^ø7?$/, 'm7b5')
    .replace(/^\+$/, 'aug').replace(/sus$/, 'sus4').replace('mmaj7', 'mMaj7')
  const tones = intervals[quality]?.map(offset => chroma(noteValue(root!) + offset))
  if (bass && tones && !tones.includes(chroma(noteValue(bass)))) tones.push(chroma(noteValue(bass)))
  return tones
}

// A broken chord can start on a low bass and supply its third and fifth a beat later.
function brokenChord(groups: Map<number, number[]>, at: number): number[] {
  const notes: number[] = []
  for (let beat = at; beat <= at + 1; beat += 1 / SCORE_CELLS_PER_BEAT) {
    const group = groups.get(beat) ?? []
    if (beat > at && group.length >= 3) return []
    notes.push(...group)
  }
  return notes
}

function identifyShape(notes: number[], names: string[]): Pick<Harmony, 'symbol' | 'tones'> | undefined {
  if (notes.length < 3) return
  const root = notes[0]!
  if (notes.some(n => n < root)) return
  const tones = [...new Set(notes.map(chroma))]
  const quality = inferredQualities.find(key => {
    const shape = intervals[key]!
    return shape.length === tones.length && shape.every(semitones => tones.includes(chroma(root + semitones)))
  })
  if (quality !== undefined) return { tones, symbol: names[chroma(root)]! + quality }
}

// Only use complete root-position shapes. Never populate the visible chord labels.
function inferHarmony(version: ScoreVersion): Harmony[] {
  const groups = new Map<number, number[]>()
  for (const note of noteSpans(version)) {
    const group = groups.get(note.start) ?? []
    group.push(pitchToMidi(note.pitch))
    groups.set(note.start, group)
  }
  const names = namesForSignature(version.keySignature ?? 'C')
  const tonic = noteValue(version.keySignature ?? 'C')
  const harmony: Harmony[] = []
  for (const [at, group] of groups) {
    const prior = harmony.at(-1)
    if (prior && prior.end! > at && (group.length >= 3 || at % 4 === 0)) prior.end = at
    if (group[0]! > 60) continue
    // Try all voices first so a borrowed seventh or suspension stays in the chord.
    const inKey = group.filter(n => scale.includes(chroma(n - tonic)))
    const extra = inKey.length === group.length - 1 && inKey[0] === group[0]
    const shape = identifyShape(group, names)
      ?? (at % 4 === 0 && group.length >= 2 ? identifyShape(brokenChord(groups, at), names) : undefined)
      ?? (extra ? identifyShape(inKey, names) : undefined)
    if (!shape) continue
    harmony.push({ at, end: (Math.floor(at / 4) + 1) * 4, ...shape, inferred: true })
  }
  return harmony
}

export function reviewPitches(
  version: ScoreVersion, harmony: Harmony[], attacks: ReviewAttack[], energy: PitchEnergyFile,
): PitchReview[] {
  if (!version.keySignature || !harmony.length) return []
  const tonic = noteValue(version.keySignature)
  const inKey = (midi: number) => scale.includes(chroma(midi - tonic))
  const notes = noteSpans(version)
  const reviews: PitchReview[] = []
  for (const attack of attacks) {
    const { at, midi } = attack
    if (inKey(midi)) continue
    const chord = harmony.findLast(item => item.at <= at)
    if (!chord || at >= (chord.end ?? Infinity) || chord.tones.includes(chroma(midi))) continue
    const note = notes.find(n => n.start === at && pitchToMidi(n.pitch) === midi)
    if (!note || isPassingTone(note, notes)) continue
    const neighbors = [midi - 1, midi + 1].filter(n => n >= 21 && n <= 108 && inKey(n))
    const free = neighbors.filter(n => !notes.some(other => overlaps(other, note) && pitchToMidi(other.pitch) === n))
    const levels = pitchLevels(energy, attack)
    const candidates = free.sort((a, b) =>
      (levels.get(b) ?? -1) - (levels.get(a) ?? -1) || Number(chord.tones.includes(chroma(b))) - Number(chord.tones.includes(chroma(a))))
    reviews.push({ at, midi, chord: chord.symbol, candidates })
  }
  return reviews
}

function overlaps(a: NoteSpan, b: NoteSpan): boolean {
  return a.start < b.start + b.duration && b.start < a.start + a.duration
}

function isPassingTone(note: NoteSpan, notes: NoteSpan[]): boolean {
  if (note.duration > 1) return false
  const midi = pitchToMidi(note.pitch)
  const nearby = notes.filter(n => n.staff === note.staff && Math.abs(pitchToMidi(n.pitch) - midi) === 1)
  return nearby.some(n => n.start + n.duration === note.start)
    && nearby.some(n => n.start === note.start + note.duration)
}

function pitchLevels(energy: PitchEnergyFile, attack: ReviewAttack): Map<number, number> {
  const levels = new Map<number, number>()
  for (const samples of energy.pitches) {
    if (Math.abs(samples.midi - attack.midi) > 1) continue
    const t = attack.startSeconds - samples.startSeconds
    const from = Math.ceil(t / samples.frameSeconds)
    const until = Math.ceil((t + ATTACK_WINDOW_SECONDS) / samples.frameSeconds)
    if (from < 0 || until > samples.values.length || from >= until) continue
    levels.set(samples.midi, Math.max(...samples.values.slice(from, until)))
  }
  return levels
}
