import type { ScoreLyricCue, ScoreVersion, ScoreStaff, ScoreChord } from '../arrangement/types'
import type { ViewerScoreData } from '../../tools/audio-score-viewer/viewerData'

export const SCORE_DOCUMENT_SCHEMA_VERSION = 1

export type ScoreEdits = Pick<ScoreVersion, 'keySignature' | 'pedalIntervals' | 'playbackStartBeat'> & {
  reviewed?: string[]
  title?: string
  tempo?: number
  lyrics?: ScoreLyricCue[][]
  bars?: Record<number, { staves: ScoreStaff[]; chords: ScoreChord[] }>
}
export type ScoreView = { transposeOffset: number }

export type ScoreDocument = {
  id: string
  schemaVersion: typeof SCORE_DOCUMENT_SCHEMA_VERSION
  title: string
  createdAt: string
  updatedAt: string
  revision: number
  edits: ScoreEdits
  draft: ScoreEdits | null
  view: ScoreView
  thumbnail?: Blob
}

export type ScoreDocumentSummary = Pick<ScoreDocument, 'id' | 'title' | 'createdAt' | 'updatedAt' | 'thumbnail'> & {
  hasDraft: boolean
}

export type OpenedScoreDocument = { document: ScoreDocument, source: ViewerScoreData }
export type CreateScoreDocumentInput = { document: ScoreDocument, source: ViewerScoreData, audio?: Blob }
export type SaveScoreEditsResult = { revision: number } | { conflict: true }

/** Every read and write of score data goes through this; a server-backed store replaces it after sign-in. */
export interface ScoreDocumentStore {
  /** False when the browser refused storage and data lasts only until the tab closes. */
  readonly persistent: boolean
  list(): Promise<ScoreDocumentSummary[]>
  get(id: string): Promise<OpenedScoreDocument | null>
  /** Keeps a score already stored under the same id, such as one another tab created and edited first. */
  create(input: CreateScoreDocumentInput): Promise<void>
  /** Reject the entire import on any failure, including duplicate ids. */
  createMany(inputs: CreateScoreDocumentInput[]): Promise<void>
  /** Skipped when the score was saved after this draft's revision, so a stale draft cannot return after reload. */
  saveDraft(id: string, draft: ScoreEdits | null, expectedRevision: number): Promise<void>
  saveView(id: string, view: ScoreView): Promise<void>
  save(id: string, edits: ScoreEdits, expectedRevision: number): Promise<SaveScoreEditsResult>
  rename(id: string, title: string): Promise<void>
  setThumbnail(id: string, thumbnail: Blob): Promise<void>
  remove(id: string): Promise<void>
  getAudio(id: string): Promise<Blob | null>
}

export function createScoreDocument(input: { id: string, title: string, now: Date }): ScoreDocument {
  const time = input.now.toISOString()
  return {
    id: input.id, schemaVersion: SCORE_DOCUMENT_SCHEMA_VERSION, title: input.title,
    createdAt: time, updatedAt: time, revision: 0, edits: {}, draft: null, view: { transposeOffset: 0 },
  }
}

export function summarizeScoreDocument(document: ScoreDocument): ScoreDocumentSummary {
  const { id, title, createdAt, updatedAt, thumbnail } = document
  return { id, title, createdAt, updatedAt, thumbnail, hasDraft: document.draft !== null }
}

export function sortNewestFirst(summaries: ScoreDocumentSummary[]): ScoreDocumentSummary[] {
  return [...summaries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function mergeEdits(previous: ScoreEdits, change: ScoreEdits): ScoreEdits {
  const merged = { ...previous, ...change }
  if (change.reviewed) merged.reviewed = [...new Set([...(previous.reviewed ?? []), ...change.reviewed])]
  if (change.bars) merged.bars = { ...previous.bars, ...change.bars }
  return merged
}

export function applyNotation(version: ScoreVersion, edits: ScoreEdits): ScoreVersion {
  const { bars, keySignature, pedalIntervals, playbackStartBeat } = edits
  const result = { ...version }
  if (edits.reviewed && version.suggestions) {
    const hidden = new Set(edits.reviewed)
    result.suggestions = version.suggestions.filter(issue => !hidden.has(issue.id))
  }
  if (keySignature) result.keySignature = keySignature
  if (pedalIntervals) result.pedalIntervals = pedalIntervals
  if (playbackStartBeat !== undefined) result.playbackStartBeat = playbackStartBeat
  if (bars) result.measures = version.measures.map((measure, i) => {
    const bar = bars[i]
    return bar ? { ...measure, ...bar, chordSymbols: bar.chords.map(c => c.symbol) } : measure
  })
  return result
}

export function applyScoreEdits(source: ViewerScoreData, edits: ScoreEdits): ViewerScoreData {
  if (!Object.keys(edits).length) return source
  const version = applyNotation(source.version, edits)
  if (edits.lyrics) version.measures = version.measures.map((measure, i) =>
    ({ ...measure, lyrics: edits.lyrics?.[i] ?? measure.lyrics }))
  return { ...source, title: edits.title ?? source.title, tempo: edits.tempo ?? source.tempo, version }
}

/** What the score page shows: the transcription with the document's title and saved edits. */
export function toScoreData(opened: OpenedScoreDocument): ViewerScoreData {
  return { ...applyScoreEdits(opened.source, opened.document.edits), title: opened.document.title }
}

/** Change rules shared by every store, so a server-backed store behaves the same way. */
export function updateScoreDocument(document: ScoreDocument, change: Partial<ScoreDocument>, now: Date): ScoreDocument {
  return { ...document, ...change, updatedAt: now.toISOString() }
}

export function saveScoreDraft(document: ScoreDocument, draft: ScoreEdits | null, expectedRevision: number, now: Date): ScoreDocument | null {
  if (document.revision !== expectedRevision) return null
  return updateScoreDocument(document, { draft }, now)
}

export function saveScoreEdits(document: ScoreDocument, edits: ScoreEdits, expectedRevision: number, now: Date): ScoreDocument | null {
  if (document.revision !== expectedRevision) return null
  const { title = document.title, ...notation } = edits
  return updateScoreDocument(document, { title, edits: notation, draft: null, revision: document.revision + 1 }, now)
}

export function scoreNotFound(): Error {
  return new Error('Score not found.')
}

/** A storage failure whose message can be shown to the user as is. */
export class ScoreStorageError extends Error {}

export function toScoreStorageError(cause: unknown): unknown {
  if (cause instanceof DOMException && cause.name === 'QuotaExceededError') {
    return new ScoreStorageError('Storage is full. Delete scores you no longer need.')
  }
  return cause
}
