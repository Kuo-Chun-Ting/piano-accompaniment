import { expect, it } from 'vitest'
import { detectKey } from '../../../shared/audio-transcription/detectKey'

const notes = (pitches: number[], durations: number[]) => pitches.map((midi, i) => ({
  midi, startSeconds: 0, endSeconds: durations[i]!,
}))

it('test_detectKey_when_durations_favor_relative_keys_then_distinguishes_the_modes', () => {
  const whiteKeys = [60, 62, 64, 65, 67, 69, 71]
  expect(detectKey(notes(whiteKeys, [8, 2, 5, 2, 6, 2, 1]))?.best)
    .toMatchObject({ tonic: 0, mode: 'major' })
  expect(detectKey(notes(whiteKeys, [5, 2, 6, 2, 2, 8, 1]))?.best)
    .toMatchObject({ tonic: 9, mode: 'minor' })
})

it('test_detectKey_when_no_pitch_evidence_then_returns_null', () => {
  expect(detectKey([])).toBeNull()
  expect(detectKey(notes([132, 60], [1, 0]))).toBeNull()
  expect(detectKey(notes(Array.from({ length: 12 }, (_, i) => 60 + i), Array(12).fill(1)))).toBeNull()
})
