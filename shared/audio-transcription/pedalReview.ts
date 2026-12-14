import { chroma, pitchToMidi } from '../arrangement/pitch'
import type { ScorePedalInterval, ScoreVersion } from '../arrangement/types'
import { noteSpans } from '../score-editing/notes'
import type { Harmony } from './harmonyReview'
import { SCORE_CELLS_PER_BEAT } from './scoreTimeline'

const CELL = 1 / SCORE_CELLS_PER_BEAT
const RELEASE_SECONDS = 0.12

type PedalSuggestion = { start: number; end: number; at: number; chord: string }
type KeyPress = { start: number; release: number; midi: number }

export function reviewPedals(version: ScoreVersion, harmony: Harmony[], bpm: number): PedalSuggestion[] {
  const changes = harmony.filter(isChordChange)
  const pedals = version.pedalIntervals ?? []
  if (!changes.length || !pedals.length) return []

  const notes = noteSpans(version).map(note => ({
    start: note.start, release: note.start + note.duration, midi: pitchToMidi(note.pitch),
  }))
  const suggestions: PedalSuggestion[] = []
  for (const pedal of pedals) {
    const spill = findSpill(pedal, notes, changes, bpm)
    if (spill) suggestions.push(spill)
  }
  return suggestions
}

function isChordChange(current: Harmony, index: number, harmony: Harmony[]): boolean {
  const previous = harmony[index - 1]
  if (!previous?.tones.length || !current.tones.length) return false
  if (previous.end !== undefined && previous.end < current.at) return false
  return current.tones.some(tone => !previous.tones.includes(tone))
    || previous.tones.some(tone => !current.tones.includes(tone))
}

function findSpill(
  pedal: ScorePedalInterval,
  notes: KeyPress[],
  changes: Harmony[],
  bpm: number,
): PedalSuggestion | undefined {
  const { startBeatOffset: start, endBeatOffset: end } = pedal
  for (const { at, tones, symbol } of changes) {
    if (at < start) continue
    if ((end - at) * 60 <= RELEASE_SECONDS * bpm) break
    if (at - start <= CELL / 2 && at + CELL >= end) continue

    const incoming = notes.filter(note => note.start === at).map(note => chroma(note.midi))
    if (!incoming.some(tone => tones.includes(tone))) continue
    const carried = notes.filter(note => note.start < at && start <= note.release && note.release <= at)
    const common = new Set([...tones, ...incoming])
    if (carried.some(note => !common.has(chroma(note.midi)))) {
      return { start, end, at, chord: symbol }
    }
  }
}

export function adjustPedal({ start, end, at }: Pick<PedalSuggestion, 'start' | 'end' | 'at'>): ScorePedalInterval {
  // A pedal pressed exactly on the change still catches the old releases. The next
  // grid cell excludes them while keeping even the shortest new notes sustained.
  return at - start <= CELL / 2
    ? { startBeatOffset: at + CELL, endBeatOffset: end }
    : { startBeatOffset: start, endBeatOffset: at }
}
