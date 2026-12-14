import { expect, test } from 'vitest'
import { cleanTranscribedNotes, type PitchEnergyFile } from '../../../shared/audio-transcription/onsetCleaning'
import { buildScoreTimeline } from '../../../shared/audio-transcription/scoreTimeline'
import { convertTranscriptionToScore } from '../../../shared/audio-transcription/midiToScore'
import { reviewTranscription } from '../../../shared/audio-transcription/scoreReview'
import { parseViewerData } from '../../../tools/audio-score-viewer/viewerData'
import { applyNotation } from '../../../shared/score-library/scoreDocument'
import { mergeRepeat } from '../../../shared/score-editing/suggestions'
import { noteSpans } from '../../../shared/score-editing/notes'
import { verifyScorePlayback } from '../../../shared/audio-transcription/scoreVerification'
import { pitchReviewCase } from '../../fixtures/scoreReview'

function repeatedNote(next: number, end: number, velocity = 40) {
  const energy: PitchEnergyFile = { noiseFloor: 0.01, pitches: [
    { midi: 65, startSeconds: 0, frameSeconds: 0.01, values: Array(600).fill(0.5) },
  ] }
  const cleaned = cleanTranscribedNotes([
    { midi: 65, startSeconds: 0, endSeconds: end, velocity: 64 },
    { midi: 65, startSeconds: next, endSeconds: next + 0.5, velocity },
  ], energy)
  const input = { notes: cleaned.notes, bpm: 60, durationSeconds: 6 }
  const timeline = buildScoreTimeline(input)
  const version = convertTranscriptionToScore(input, timeline)
  return () => reviewTranscription(version, input, timeline, energy, cleaned.suspectOnsets)
}

test('test_reviewTranscription_when_rapid_repeat_lacks_evidence_then_survives_viewer_validation_once', () => {
  // Arrange
  const review = repeatedNote(0.15, 0.149)
  // Act
  const { version } = parseViewerData({ version: review(), title: 'Review', tempo: 60 })
  // Assert
  expect(version.suggestions).toEqual([{ kind: 'repeat', at: 0.25, pitch: 'F4', staff: 'treble', id: expect.any(String) }])
  expect(noteSpans(version)).toHaveLength(2)
})

test('test_reviewTranscription_when_a_faint_repeat_spans_a_bar_then_marks_only_the_first_head', () => {
  // Arrange
  const review = repeatedNote(3.75, 3.749, 3)
  // Act
  const version = review()
  // Assert
  expect(version.suggestions).toHaveLength(1)
  expect(version.suggestions![0]).toMatchObject({ kind: 'repeat', at: 3.75, pitch: 'F4' })
  expect(noteSpans(version)[1]?.duration).toBe(0.5)
})

test('test_reviewTranscription_when_previous_note_ended_long_ago_then_does_not_suggest_deletion', () => {
  // Arrange
  const review = repeatedNote(4, 0.25, 3)
  // Act
  const version = review()
  // Assert
  expect(version.suggestions).toBeUndefined()
  expect(noteSpans(version)).toHaveLength(2)
})

test('test_reviewTranscription_when_pitch_and_pedal_have_strong_evidence_then_only_adds_suggestions', () => {
  // Arrange
  const { input, timeline, version, energy } = pitchReviewCase()
  const before = structuredClone({ input, version })

  // Act
  const result = reviewTranscription(version, input, timeline, energy, [])

  // Assert
  expect({ input, version }).toEqual(before)
  const { version: score } = parseViewerData({ version: result, title: 'Review', tempo: input.bpm })
  expect(score.suggestions).toMatchObject([
    { kind: 'pitch', at: 0 },
    { kind: 'pitch', at: 1.25, pitch: 'F#4', candidates: ['G4', 'F4'] },
    { kind: 'pedal', at: 2, start: 1.96, chord: 'F' },
  ])
  expect(score.measures).toEqual(before.version.measures)
  expect(score.pedalIntervals).toEqual(before.version.pedalIntervals)
  expect(verifyScorePlayback({ ...input, version: result, originSeconds: 0 }).issues).toEqual([])
})

test('test_reviewTranscription_when_repeat_is_uncertain_and_pedal_is_detected_then_keeps_raw_evidence', () => {
  // Arrange
  const { input, timeline, version, energy } = pitchReviewCase()

  // Act
  const result = reviewTranscription(version, input, timeline, energy, [input.notes[1]!])

  // Assert
  expect(result.measures).toEqual(version.measures)
  expect(result.pedalIntervals).toEqual(version.pedalIntervals)
  expect(result.suggestions?.map(s => s.kind)).toEqual(['pitch', 'repeat', 'pedal'])
})

test('test_reviewTranscription_when_candidate_overstretches_the_hand_then_keeps_the_original_pitch', () => {
  // Arrange
  const { input, timeline, version, energy } = pitchReviewCase()
  const events = version.measures[0]!.staves[0]!.voices[0]!.events
  events.find(e => e.startBeat === 2.25)!.notes.push({ pitch: 'D3' })

  // Act
  const result = reviewTranscription(version, input, timeline, energy, [])

  // Assert
  expect(result.measures).toEqual(version.measures)
  expect(result.suggestions).toContainEqual(expect.objectContaining({ at: 1.25, kind: 'pitch' }))
})

test('test_reviewTranscription_when_two_pitches_share_a_candidate_then_keeps_both_originals', () => {
  // Arrange
  const { input, timeline, version, energy } = pitchReviewCase()
  input.notes.push({ ...input.notes[1]!, midi: 68 })
  const events = version.measures[0]!.staves[0]!.voices[0]!.events
  events.find(e => e.startBeat === 2.25)!.notes.push({ pitch: 'G#4' })

  // Act
  const result = reviewTranscription(version, input, timeline, energy, [])

  // Assert
  expect(result.suggestions?.filter(s => s.at === 1.25)).toMatchObject([
    { kind: 'pitch', pitch: 'F#4' }, { kind: 'pitch', pitch: 'G#4' },
  ])
  expect(noteSpans(result).filter(n => n.start === 1.25).map(n => n.pitch)).toEqual(['F#4', 'G#4'])
})

test('test_reviewTranscription_when_inferred_pedal_follows_last_beat_then_preserves_the_detected_beat_interval', () => {
  // Arrange
  const { input, energy } = pitchReviewCase()
  input.beatSeconds = [0, 1.3, 2]
  const timeline = buildScoreTimeline(input)
  const version = convertTranscriptionToScore(input, timeline)
  version.measures[0]!.chords = [{ startBeat: 1, symbol: 'C' }, { startBeat: 3, symbol: 'F' }]

  // Act
  const result = reviewTranscription(version, input, timeline, energy, [])

  // Assert
  expect(result.pedalIntervals).toEqual(version.pedalIntervals)
  expect(result.suggestions).toContainEqual(expect.objectContaining({ kind: 'pedal', at: 2 }))
  expect(verifyScorePlayback({ ...input, version: result, originSeconds: 0 }).issues).toEqual([])
})

test('test_reviewTranscription_when_chord_layout_shortens_a_held_note_then_merge_restores_tail_and_keeps_other_notes', () => {
  // Arrange
  const energy = { noiseFloor: 0.01, pitches: [
    { midi: 72, startSeconds: 0, frameSeconds: 0.01, values: Array(150).fill(0.5) },
  ] }
  const cleaned = cleanTranscribedNotes([
    { midi: 72, startSeconds: 0, endSeconds: 0.749, velocity: 66 },
    { midi: 76, startSeconds: 0, endSeconds: 0.5, velocity: 70 },
    { midi: 67, startSeconds: 0.5, endSeconds: 0.75, velocity: 65 },
    { midi: 72, startSeconds: 0.75, endSeconds: 1, velocity: 3 },
  ], energy)
  const input = { notes: cleaned.notes, bpm: 60, durationSeconds: 4 }
  const timeline = buildScoreTimeline(input)
  const original = convertTranscriptionToScore(input, timeline)
  const reviewed = reviewTranscription(original, input, timeline, energy, cleaned.suspectOnsets)
  const { version } = parseViewerData({ version: reviewed, title: 'Review', tempo: 60 })
  const notes = noteSpans(version)
  const repeat = notes.find(n => n.start === 0.75)!
  // Act
  const edits = mergeRepeat(version, repeat)
  // Assert
  expect(notes.find(n => n.pitch === 'C5')?.duration).toBe(0.5)
  expect(edits).toBeDefined()
  const result = noteSpans(applyNotation(version, edits!))
  expect(result.filter(n => n.pitch === 'C5')).toMatchObject([{ start: 0, duration: 1 }])
  expect(result.filter(n => n.pitch !== 'C5')).toEqual(notes.filter(n => n.pitch !== 'C5'))
  expect(mergeRepeat(original, repeat)).toBeUndefined()
})
