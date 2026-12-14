import { expect, test } from 'vitest'
import type { ScoreVersion } from '../../../shared/arrangement/types'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'
import { convertTranscriptionToScore } from '../../../shared/audio-transcription/midiToScore'
import { verifyScoreNotation } from '../../../shared/audio-transcription/scoreVerification'
import type { TranscribedNote } from '../../../shared/audio-transcription/types'

function note(midi: number, startSeconds = 0, endSeconds = 1): TranscribedNote {
  return { midi, startSeconds, endSeconds, velocity: 90 }
}

type PlayedNote = [pitch: string, staff: string, start: number, duration: number]

function playedNotes(score: ScoreVersion): PlayedNote[] {
  return buildPlaybackSchedule(score, 60).events
    .filter(event => event.pitches.length)
    .map((event): PlayedNote => [event.pitches[0]!, event.staffId, event.startSeconds, event.durationSeconds])
    .sort(([left], [right]) => left.localeCompare(right))
}

test('test_convertTranscriptionToScore_when_middle_c_split_exceeds_a_tenth_then_changes_hands_without_changing_releases', () => {
  // Arrange
  const notes = [note(36, 0, 2), note(57, 0, 2), note(72)]

  // Act
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })

  // Assert
  expect(playedNotes(score)).toEqual([
    ['A3', 'treble', 0, 2],
    ['C2', 'bass', 0, 2],
    ['C5', 'treble', 0, 1],
  ])
  expect(verifyScoreNotation(score).issues).toEqual([])
})

test.each([0, 3])('test_convertTranscriptionToScore_when_a_new_note_crosses_a_held_note_at_%i_then_keeps_the_held_note_tied', (start) => {
  // Arrange
  const notes = [note(36, start, start + 1), note(50, start, start + 2), note(60, start + 1, start + 2)]

  // Act
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 8 })

  // Assert
  expect(playedNotes(score)).toEqual([
    ['C2', 'bass', start, 1],
    ['C4', 'treble', start + 1, 1],
    ['D3', 'treble', start, 2],
  ])
  expect(verifyScoreNotation(score).issues).toEqual([])
})

test('test_convertTranscriptionToScore_when_span_is_exactly_a_major_tenth_then_leaves_the_assignment_intact', () => {
  // Arrange
  const notes = [note(41), note(57), note(72)]

  // Act
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })

  // Assert
  expect(playedNotes(score)).toEqual([
    ['A3', 'bass', 0, 1],
    ['C5', 'treble', 0, 1],
    ['F2', 'bass', 0, 1],
  ])
})

test('test_convertTranscriptionToScore_when_no_playable_split_exists_then_preserves_all_notes_and_the_original_split', () => {
  // Arrange
  const notes = [note(36), note(57), note(84)]

  // Act
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })

  // Assert
  expect(playedNotes(score)).toEqual([
    ['A3', 'bass', 0, 1],
    ['C2', 'bass', 0, 1],
    ['C6', 'treble', 0, 1],
  ])
})

test('test_convertTranscriptionToScore_when_moving_a_note_would_force_a_sixth_finger_then_keeps_the_original_split', () => {
  // Arrange
  const notes = [36, 57, 62, 64, 67, 69, 72].map(midi => note(midi))

  // Act
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })

  // Assert
  const played = playedNotes(score)
  expect(played).toHaveLength(7)
  expect(played.filter(([, staff]) => staff === 'bass')).toEqual([
    ['A3', 'bass', 0, 1],
    ['C2', 'bass', 0, 1],
  ])
})

test('test_convertTranscriptionToScore_when_moving_a_held_note_would_overload_a_later_chord_then_preserves_the_original_hand', () => {
  // Arrange
  const notes = [
    note(36, 0, 2), note(57, 0, 2), note(72),
    ...[62, 64, 65, 67, 69].map(midi => note(midi, 1, 2)),
  ]

  // Act
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })

  // Assert
  const played = playedNotes(score)
  expect(played).toHaveLength(8)
  expect(played).toContainEqual(['A3', 'bass', 0, 2])
})

test.each([1.25, 1.75])('test_verifyScoreNotation_when_reassignment_requires_a_%f_beat_chord_under_a_held_note_then_accepts_its_ties', (duration) => {
  // Arrange
  const end = 1 + duration
  const notes = [note(36), note(50, 0, end), note(60, 1, end)]
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })

  // Act
  const result = verifyScoreNotation(score)

  // Assert
  expect(playedNotes(score)).toEqual([
    ['C2', 'bass', 0, 1],
    ['C4', 'treble', 1, duration],
    ['D3', 'treble', 0, end],
  ])
  expect(result.issues).toEqual([])
})

test('test_verifyScoreNotation_when_a_voice_continues_past_a_reassigned_chord_then_only_accepts_necessary_ties', () => {
  // Arrange
  const notes = [note(36, 0, 2), note(57, 0, 2), note(72, 0, 1.25)]
  const score = convertTranscriptionToScore({ notes, bpm: 60, durationSeconds: 4 })
  const longer = structuredClone(score)
  const events = longer.measures[0]!.staves.find(staff => staff.id === 'treble')!.voices[0]!.events
  events[1]!.durationBeats = 0.5
  events[2]!.startBeat = 2.5
  events[2]!.durationBeats = 0.5

  // Act
  const necessary = verifyScoreNotation(score)
  const redundant = verifyScoreNotation(longer)

  // Assert
  expect(necessary.issues).toEqual([])
  expect(redundant.issues).toEqual([expect.objectContaining({ kind: 'redundant-tie', durationBeats: 1.5 })])
})
