import { expect, test } from 'vitest'
import { convertTranscriptionToScore } from '../../../shared/audio-transcription/midiToScore'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'
import { buildScoreTimeline } from '../../../shared/audio-transcription/scoreTimeline'
import { getReferenceAudioSeconds } from '../../../shared/audio/referenceAudio'
import type { TranscriptionInput } from '../../../shared/audio-transcription/types'

function note(midi: number, startSeconds: number, endSeconds: number) {
  return { midi, startSeconds, endSeconds, velocity: 80 }
}

test('test_convertTranscriptionToScore_when_recording_starts_with_four_pickup_notes_then_keeps_downbeat_and_rests', () => {
  // Arrange
  const input: TranscriptionInput = {
    bpm: 90, durationSeconds: 8.1, firstDownbeatSeconds: 5.53, measureCount: 1,
    beatSeconds: [4.87, 5.53, 6.19, 6.87, 7.53], downbeatSeconds: [5.53],
    notes: [note(76, 4.205, 4.56), note(78, 4.533, 4.93), note(81, 4.868, 4.93),
      note(83, 5.205, 5.26), note(57, 5.533, 6.19)],
    lyricSegments: [{ startSeconds: 5.53, endSeconds: 6, text: 'one' }],
    pedalEvents: [{ timeSeconds: 4.87, value: 127 }, { timeSeconds: 5.53, value: 0 }],
  }
  // Act
  const version = convertTranscriptionToScore(input)
  const events = buildPlaybackSchedule(version, input.bpm).events.filter(e => e.pitches.length)
  // Assert
  expect(version.measures).toHaveLength(2)
  expect(events.map(e => [e.measureIndex, e.startBeat, e.pitches[0]])).toEqual([
    [0, 3, 'E5'], [0, 3.5, 'F#5'], [0, 4, 'A5'], [0, 4.5, 'B5'], [1, 1, 'A3'],
  ])
  expect(version.measures[0]?.staves[0]?.voices[0]?.events[0]).toMatchObject({ notes: [], durationBeats: 2 })
  expect(version.measures[1]?.lyrics).toEqual([{ startBeat: 1, text: 'one' }])
  expect(version.pedalIntervals).toEqual([{ startBeatOffset: 3, endBeatOffset: 4 }])
  expect(version.playbackStartBeat).toBe(2)
})

test('test_buildScoreTimeline_when_recording_starts_on_beat_four_then_supports_virtual_beats_before_audio', () => {
  // Arrange
  const input = { bpm: 120, durationSeconds: 3, firstDownbeatSeconds: 0.5, notes: [note(71, 0, 0.45)] }
  // Act
  const timeline = buildScoreTimeline(input)
  const version = convertTranscriptionToScore(input)
  // Assert
  expect(version.playbackStartBeat).toBe(3)
  const reference = { ...timeline, src: 'piano.wav', sourceBpm: 120 }
  expect(getReferenceAudioSeconds(reference, 3)).toBe(0)
  expect(getReferenceAudioSeconds(reference, 4)).toBe(0.5)
})

test('test_buildScoreTimeline_when_attack_is_slightly_early_on_downbeat_then_avoids_empty_pickup_measure', () => {
  // Arrange
  const input = { bpm: 120, durationSeconds: 3, firstDownbeatSeconds: 1, notes: [note(60, 0.99, 1.4)] }
  // Act
  const version = convertTranscriptionToScore(input)
  // Assert
  expect(version.measures).toHaveLength(1)
  expect(version.playbackStartBeat).toBeUndefined()
})

test('test_convertTranscriptionToScore_when_intro_spans_multiple_bars_then_keeps_all_notes_and_measure_count', () => {
  // Arrange
  const input = { bpm: 120, durationSeconds: 7, firstDownbeatSeconds: 5, measureCount: 1,
    notes: [note(72, 0, 0.5), note(74, 4.5, 5), note(76, 5, 5.5)] }
  // Act
  const score = convertTranscriptionToScore(input)
  // Assert
  expect(score.measures).toHaveLength(4)
  expect(buildPlaybackSchedule(score, 120).events.filter(e => e.pitches.length).map(e =>
    [e.measureIndex, e.startBeat, e.pitches[0]])).toEqual([[0, 3, 'C5'], [2, 4, 'D5'], [3, 1, 'E5']])
})
