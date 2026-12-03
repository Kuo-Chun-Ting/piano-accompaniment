import type { TranscribedNote, TranscriptionInput } from './types'

export const SCORE_CELLS_PER_BEAT = 4
const BEATS_PER_BAR = 4

export type ScoreTimeline = {
  scoreStartSeconds: number
  beatSeconds: number[]
  downbeatSeconds?: number[]
  firstNoteSeconds?: number
  pickupMeasures: number
}

export function buildScoreTimeline(input: TranscriptionInput): ScoreTimeline {
  const downbeat = input.firstDownbeatSeconds ?? 0
  const beats = [...new Set(input.beatSeconds ?? [])].filter(Number.isFinite).sort((a, b) => a - b)
  const earlier = beats.filter(t => t < downbeat)
  const later = beats.filter(t => t > downbeat)
  const previous = earlier.at(-1)
  const interval = previous !== undefined ? downbeat - previous : (later[0] ?? downbeat + 60 / input.bpm) - downbeat
  const notes = input.notes.filter(isValidNote)
  const first = notes.reduce((earliest, n) => Math.min(earliest, n.startSeconds), downbeat)
  const firstEnd = notes.reduce((earliest, n) => Math.min(earliest, n.endSeconds), Infinity)
  const reversed = [downbeat]
  let boundary = downbeat
  let step = interval
  // A slightly early attack can round onto the barline if it is still sounding there.
  while (boundary - first >= step / (2 * SCORE_CELLS_PER_BEAT) || firstEnd <= boundary) {
    for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
      const prior = earlier.pop() ?? boundary - step
      step = boundary - prior
      boundary = prior
      reversed.push(prior)
    }
  }
  const prefix = reversed.reverse().slice(0, -1)
  const pickupBars = prefix.filter((_, index) => index % BEATS_PER_BAR === 0)
  return {
    scoreStartSeconds: prefix[0] ?? downbeat,
    beatSeconds: [...prefix, downbeat, ...later],
    downbeatSeconds: pickupBars.length
      ? [...pickupBars, ...(input.downbeatSeconds?.length ? input.downbeatSeconds : [downbeat])]
      : input.downbeatSeconds,
    ...(pickupBars.length > 0 && { firstNoteSeconds: first }),
    pickupMeasures: pickupBars.length,
  }
}

export function isValidNote(note: TranscribedNote): boolean {
  return Number.isInteger(note.midi)
    && note.midi >= 0
    && note.midi <= 127
    && Number.isFinite(note.startSeconds)
    && Number.isFinite(note.endSeconds)
    && note.endSeconds > note.startSeconds
}
