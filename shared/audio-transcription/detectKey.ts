import type { TranscribedNote } from './types'

// Krumhansl–Kessler profiles, starting on the tonic in chromatic order.
const profiles = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
}

// Zero mean and unit length make the dot product equal to Pearson correlation.
function normalize(values: number[]): number[] | null {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const centered = values.map(value => value - mean)
  const norm = Math.hypot(...centered)
  return norm > 0 ? centered.map(value => value / norm) : null
}

type KeyCandidate = { tonic: number, mode: keyof typeof profiles, score: number }
type PitchedNote = Pick<TranscribedNote, 'midi' | 'startSeconds' | 'endSeconds'>

export function detectKey(notes: readonly PitchedNote[]): { best: KeyCandidate, runnerUp: KeyCandidate } | null {
  const durations: number[] = Array(12).fill(0)
  for (const { midi, startSeconds, endSeconds } of notes) {
    const duration = endSeconds - startSeconds
    if (Number.isInteger(midi) && midi >= 0 && midi <= 127 && Number.isFinite(duration) && duration > 0) {
      durations[midi % 12] += duration
    }
  }
  if (Math.max(...durations) === Math.min(...durations)) return null
  const observed = normalize(durations)
  if (!observed) return null
  const candidates: KeyCandidate[] = []
  for (const mode of ['major', 'minor'] as const) {
    const profile = normalize(profiles[mode])!
    for (let tonic = 0; tonic < 12; tonic++) {
      const score = observed.reduce((sum, weight, pitch) => sum + weight * profile[(pitch - tonic + 12) % 12]!, 0)
      candidates.push({ tonic, mode, score })
    }
  }
  candidates.sort((a, b) => b.score - a.score)
  return { best: candidates[0]!, runnerUp: candidates[1]! }
}
