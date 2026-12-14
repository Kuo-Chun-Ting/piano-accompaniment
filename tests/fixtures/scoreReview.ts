import type { PitchEnergyFile } from '../../shared/audio-transcription/onsetCleaning'
import type { TranscriptionInput } from '../../shared/audio-transcription/types'
import { buildScoreTimeline } from '../../shared/audio-transcription/scoreTimeline'
import { convertTranscriptionToScore } from '../../shared/audio-transcription/midiToScore'

// The second F# has a strong G attack. Its rounded release also overlaps the next pedal.
export function pitchReviewCase() {
  const input = {
    notes: [
      { midi: 66, startSeconds: 0.1, endSeconds: 0.5, velocity: 64 },
      { midi: 66, startSeconds: 1.2, endSeconds: 1.93, velocity: 70 },
      { midi: 69, startSeconds: 2, endSeconds: 2.35, velocity: 67 },
    ],
    pedalEvents: [{ timeSeconds: 1.96, value: 127 }, { timeSeconds: 3.2, value: 0 }],
    bpm: 60, durationSeconds: 4.7, beatSeconds: [0, 1, 2, 3.4, 4.7],
  } satisfies TranscriptionInput
  const timeline = buildScoreTimeline(input)
  const version = convertTranscriptionToScore(input, timeline)
  version.measures[0]!.chords = [{ startBeat: 1, symbol: 'C' }, { startBeat: 3, symbol: 'F' }]
  const energy: PitchEnergyFile = {
    noiseFloor: 0.01,
    pitches: [65, 66, 67, 68, 69].map(midi => ({
      midi, startSeconds: 0, frameSeconds: 0.01,
      values: Array.from({ length: 500 }, (_, i) => midi === 67 && i >= 120 && i < 130 ? 1 : 0),
    })),
  }
  return { input, timeline, version, energy }
}
