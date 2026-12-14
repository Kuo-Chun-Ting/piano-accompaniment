import { expect, test } from 'vitest'
import type { ScoreVersion } from '../../../shared/arrangement/types'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'
import { scoreHarmony, type Harmony } from '../../../shared/audio-transcription/harmonyReview'
import { convertTranscriptionToScore } from '../../../shared/audio-transcription/midiToScore'
import { adjustPedal, reviewPedals } from '../../../shared/audio-transcription/pedalReview'

const C = { at: 0, symbol: 'C', tones: [0, 4, 7] }
const D = { at: 1, symbol: 'D', tones: [2, 6, 9] }

function score(start: number, end: number, pitches = ['C4', 'E4']): ScoreVersion {
  return {
    level: 'rich',
    pedalIntervals: [{ startBeatOffset: start, endBeatOffset: end }],
    measures: [{
      index: 1, intensity: 'soft', sectionId: 'a', sectionLabel: '', lyrics: [], chordSymbols: [],
      staves: [{ id: 'treble', clef: 'treble', voices: [{ id: '1', events: [
        { startBeat: 1, durationBeats: 1, notes: pitches.map(pitch => ({ pitch })) },
        { startBeat: 2, durationBeats: 0.25, notes: [{ pitch: 'D4' }] },
        { startBeat: 2.25, durationBeats: 2.75, notes: [] },
      ] }] }],
    }],
  }
}

test('test_reviewPedals_when_rounding_catches_already_released_notes_then_offers_delay_without_changing_playback', () => {
  // Arrange
  const notes = [
    ...[48, 52, 55].map(midi => ({ midi, velocity: 64, at: 0, startSeconds: 0, endSeconds: 0.91 })),
    ...[50, 54, 57].map(midi => ({ midi, velocity: 64, at: 1, startSeconds: 0.95, endSeconds: 1.25 })),
  ]
  const version = convertTranscriptionToScore({
    notes, durationSeconds: 4, bpm: 60, firstDownbeatSeconds: 0,
    pedalEvents: [{ timeSeconds: 0.95, value: 127 }, { timeSeconds: 1.8, value: 0 }],
  })

  // Act
  const suggestions = reviewPedals(version, scoreHarmony(version), 60)
  const original = buildPlaybackSchedule(version, 60)
  const playback = buildPlaybackSchedule({ ...version, pedalIntervals: suggestions.map(adjustPedal) }, 60)

  // Assert
  expect(suggestions).toEqual([{ start: 0.95, end: 1.8, at: 1, chord: 'D' }])
  expect(adjustPedal(suggestions[0]!)).toEqual({ startBeatOffset: 1.25, endBeatOffset: 1.8 })
  expect(original.events.filter(e => e.pitches.length).map(e => e.durationBeats)).toEqual([1.8, 1.8, 1.8, 0.8, 0.8, 0.8])
  expect(playback.events.filter(e => e.pitches.length).map(e => e.durationBeats)).toEqual([1, 1, 1, 0.8, 0.8, 0.8])
  expect(version.pedalIntervals?.[0]?.startBeatOffset).toBe(0.95)
})

test('test_reviewPedals_when_pedal_was_detected_then_offers_exact_release_without_changing_it', () => {
  // Arrange
  const version = score(0.167, 1.75)

  // Act
  const result = reviewPedals(version, [C, D], 60)

  // Assert
  expect(result).toEqual([{ start: 0.167, end: 1.75, at: 1, chord: 'D' }])
  expect(adjustPedal(result[0]!)).toEqual({ startBeatOffset: 0.167, endBeatOffset: 1 })
})

test.each([0.875, 0.99, 1])('test_reviewPedals_when_start_is_%f_near_chord_change_then_offers_a_quarter_beat_delay', start => {
  // Arrange
  const version = score(start, 1.8, ['C4', 'E4', 'G4'])

  // Act
  const result = reviewPedals(version, [C, D], 60)

  // Assert
  expect(result).toEqual([{ start, end: 1.8, at: 1, chord: 'D' }])
  expect(adjustPedal(result[0]!)).toEqual({ startBeatOffset: 1.25, endBeatOffset: 1.8 })
})

test.each<[string, ScoreVersion, Harmony[]]>([
  ['no_prior_harmony', score(0.5, 1.8), [D]],
  ['a_gap_in_inferred_harmony', score(0.5, 1.8), [{ ...C, inferred: true, end: 0.5 }, D]],
  ['the_same_tones_repeat', score(0.5, 1.8, ['F4']), [{ ...D, at: 0 }, { ...D, symbol: 'D/A', tones: [9, 2, 6] }]],
  ['all_tails_fit_the_chord', score(0.5, 1.8, ['A3']), [C, D]],
  ['pedal_ends_before_the_change', score(0.5, 0.95), [C, D]],
  ['the_tail_is_fading', score(0.5, 1.2), [C, D]],
  ['the_pedal_misses_the_release', score(1.05, 1.8), [C, D]],
  ['delaying_would_erase_the_pedal', score(0.99, 1.25), [C, D]],
])('test_reviewPedals_when_%s_then_leaves_playback_alone', (_, version, harmony) => {
  // Act
  const result = reviewPedals(version, harmony, 120)

  // Assert
  expect(result).toEqual([])
})

test('test_reviewPedals_when_a_tied_key_is_still_held_at_the_change_then_ignores_it', () => {
  // Arrange
  const version = score(0.5, 1.8)
  const events = version.measures[0]!.staves[0]!.voices[0]!.events
  events[0]!.notes = [{ pitch: 'C4', tieToNext: true }]
  events[1]!.notes.push({ pitch: 'C4', tieFromPrevious: true })

  // Act
  const result = reviewPedals(version, [C, D], 60)

  // Assert
  expect(result).toEqual([])
})
