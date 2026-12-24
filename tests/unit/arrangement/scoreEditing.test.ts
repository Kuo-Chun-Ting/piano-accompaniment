import { expect, test } from 'vitest'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'
import { applyNotation, applyScoreEdits, createScoreDocument, saveScoreEdits, toScoreData } from '../../../shared/score-library/scoreDocument'
import { analyzeScore, transposeVersion } from '../../../shared/arrangement/transpose'
import { editNote, noteSpans, headPitchesAt, stepPitch, sourcePitch, canPlace, type NoteSpan } from '../../../shared/score-editing/notes'
import { changeChord, readChords, parseChord, changePedal } from '../../../shared/score-editing/markings'
import { parseScoreData } from '../../../shared/schemas/scoreData'

function score() {
  const data = buildAudioScoreFixture()
  data.version.keySignature = 'D'
  data.version.measures = data.version.measures.slice(0, 2)
  const staff = data.version.measures[0]!.staves[0]!
  staff.voices[0]!.events[0]!.notes = [{ pitch: 'D4' }, { pitch: 'F#4', finger: 3 }]
  data.version.measures[1]!.staves[0]!.voices[0]!.events[0]!.notes = []
  return data
}

test('test_editNote_when_one_chord_tone_shortens_then_preserves_other_tones_and_inserts_rests', () => {
  // Arrange
  const data = score()
  const version = data.version
  const tone = noteSpans(version).find(n => n.pitch === 'D4')!
  // Act
  const shorter = applyNotation(version, editNote(version, tone, { ...tone, duration: 1.25 }))
  const result = applyNotation(shorter, editNote(shorter, noteSpans(shorter).find(n => n.pitch === 'F#4')!, null))
  // Assert
  expect(noteSpans(shorter)).toContainEqual(expect.objectContaining({ pitch: 'F#4', duration: 4, finger: 3 }))
  expect(noteSpans(result).filter(n => n.staff === 'treble')).toEqual([{ ...tone, duration: 1.25 }])
  expect(result.measures[0]!.staves[0]!.voices[0]!.events.at(-1)!.notes).toEqual([])
  expect(parseScoreData({ ...data, version: result }).version).toEqual(result)
  expect(data).toEqual(score())
})

test('test_editNote_when_added_across_barline_then_plays_once_and_moves_both_halves', () => {
  // Arrange
  const version = score().version
  const note: NoteSpan = { start: 3.5, duration: 1.5, pitch: 'A4', staff: 'treble' }
  // Act
  const inserted = applyNotation(version, editNote(version, null, note))
  const moved = applyNotation(inserted, editNote(inserted, note, { ...note, staff: 'bass', finger: 4 }))
  const events = buildPlaybackSchedule(moved, 60).events.filter(e => e.pitches.includes('A4'))
  // Assert
  expect(events).toMatchObject([{ staffId: 'bass', startSeconds: 3.5, durationSeconds: 1.5 }])
  expect(noteSpans(moved)).toContainEqual({ ...note, staff: 'bass', finger: 4 })
  expect(moved.measures[1]!.staves[1]!.voices[0]!.events[0]!.notes).toContainEqual(expect.objectContaining({ pitch: 'A4', tieFromPrevious: true }))
})

test('test_headPitchesAt_when_voices_overlap_then_includes_only_heads_at_selected_beat_and_staff', () => {
  // Arrange
  const staves = score().version.measures[1]!.staves
  staves[0]!.voices[0]!.events = [
    { startBeat: 1, durationBeats: 1, notes: [{ pitch: 'D4', tieToNext: true }] },
    { startBeat: 2, durationBeats: 3, notes: [{ pitch: 'D4', tieFromPrevious: true }, { pitch: 'A4' }] },
  ]
  staves[0]!.voices.push({ id: '2', events: [{ startBeat: 1, durationBeats: 4, notes: [{ pitch: 'G4' }] }] })
  // Act
  const first = headPitchesAt(staves, 'treble', 4)
  const second = headPitchesAt(staves, 'treble', 5)
  // Assert
  expect(first).toEqual(['D4', 'G4'])
  expect(second).toEqual(['D4', 'A4'])
})

test('test_canPlace_when_next_attack_or_end_would_be_overwritten_then_refuses_duration', () => {
  // Arrange
  const spans = noteSpans(score().version)
  const note = spans.find(n => n.pitch === 'C3')!
  // Act & Assert
  expect(canPlace(spans, 8, note, { ...note, duration: 4.5 })).toBe(false)
  expect(canPlace(spans, 8, null, { ...note, start: 7, duration: 2 })).toBe(false)
  expect(canPlace(spans, 8, null, { ...note, pitch: 'B#2' })).toBe(false)
})

test('test_sourcePitch_when_editing_transposed_score_then_round_trips_with_signature', () => {
  // Arrange
  const version = score().version
  const original = noteSpans(version).find(n => n.pitch === 'D4')!
  const pitch = sourcePitch('Bb4', -1, 'D')
  // Act
  const edited = applyNotation(version, editNote(version, original, { ...original, pitch }))
  const displayed = transposeVersion(edited, -1, analyzeScore(version, 'D'))
  // Assert
  expect(pitch).toBe('B4')
  expect(noteSpans(displayed).map(n => n.pitch)).toContain('Bb4')
  expect(stepPitch('E4', 1, 'D')).toBe('F#4')
  expect(stepPitch('C4', -1, 'F')).toBe('Bb3')
  expect(sourcePitch('Gb4', 0, 'C')).toBe('Gb4')
})

test('test_changeChord_when_adding_between_notes_then_transposes_slash_bass_without_splitting_notes', () => {
  // Arrange
  const version = score().version
  // Act
  const edited = applyNotation(version, changeChord(version, 1.5, 'Dmaj7/F#'))
  const displayed = transposeVersion(edited, -2, analyzeScore(version, 'D'))
  // Assert
  expect(readChords(displayed.measures[0]!)).toEqual([{ startBeat: 2.5, symbol: 'Cmaj7/E' }])
  expect(edited.measures[0]!.staves).toEqual(version.measures[0]!.staves)
  expect(parseChord('B♭m7/D♭')).toBe('Bbm7/Db')
  expect(parseChord('H7')).toBeNull()
  expect(parseChord('C/')).toBeNull()
  expect(readChords(applyNotation(edited, changeChord(edited, 1.5, '')).measures[0]!)).toEqual([])
})

test('test_changePedal_when_dragging_then_snaps_to_half_beats_without_overlap', () => {
  // Arrange
  const intervals = [{ startBeatOffset: 1, endBeatOffset: 2 }, { startBeatOffset: 4, endBeatOffset: 5 }]
  // Act
  const updated = changePedal(intervals, 0, { startBeatOffset: 0.6, endBeatOffset: 6 }, 8)
  // Assert
  expect(updated[0]).toEqual({ startBeatOffset: 0.5, endBeatOffset: 4 })
  expect(changePedal(updated, 0, null, 8)).toEqual([intervals[1]])
})

test.each([
  { edge: 'start', next: { startBeatOffset: 1.55, endBeatOffset: 3.18 }, expected: { startBeatOffset: 1.5, endBeatOffset: 3.18 } },
  { edge: 'end', next: { startBeatOffset: 1.12, endBeatOffset: 2.62 }, expected: { startBeatOffset: 1.12, endBeatOffset: 2.5 } },
])('test_changePedal_when_dragging_one_edge_then_preserves_the_other_detected_time ($edge)', ({ next, expected }) => {
  // Arrange
  const original = { startBeatOffset: 1.12, endBeatOffset: 3.18 }

  // Act
  const adjusted = changePedal([original], 0, next, 4)

  // Assert
  expect(adjusted).toEqual([expected])
})

test.each([
  { edge: 'start', next: { startBeatOffset: 0, endBeatOffset: 3 }, expected: { startBeatOffset: 1.31, endBeatOffset: 3 } },
  { edge: 'end', next: { startBeatOffset: 2, endBeatOffset: 5 }, expected: { startBeatOffset: 2, endBeatOffset: 3.69 } },
])('test_changePedal_when_a_drag_reaches_the_next_pedal_then_release_keeps_the_preview_bound ($edge)', ({ next, expected }) => {
  // Arrange
  const intervals = [
    { startBeatOffset: 0, endBeatOffset: 1.31 },
    { startBeatOffset: 2, endBeatOffset: 3 },
    { startBeatOffset: 3.69, endBeatOffset: 5 },
  ]

  // Act
  const preview = changePedal(intervals, 1, next, 8)
  const saved = changePedal(intervals, 1, preview[1]!, 8)

  // Assert
  expect(preview[1]).toEqual(expected)
  expect(saved).toEqual(preview)
})

test('test_saveScoreEdits_when_saving_combined_draft_then_restores_title_tempo_lyrics_and_notation', () => {
  // Arrange
  const source = score()
  const document = createScoreDocument({ id: 'a', title: source.title, now: new Date() })
  const edits = { title: '楓', tempo: 84, keySignature: 'F' as const, lyrics: [[{ text: '我', startBeat: 1 }]],
    pedalIntervals: [{ startBeatOffset: 0, endBeatOffset: 1 }], ...changeChord(source.version, 0, 'F') }
  // Act
  const saved = saveScoreEdits(document, edits, 0, new Date())!
  const restored = toScoreData({ document: saved, source })
  // Assert
  expect(saved.title).toBe('楓')
  expect(restored).toEqual(applyScoreEdits(source, edits))
  expect(restored).toMatchObject({ title: '楓', tempo: 84, version: { keySignature: 'F', pedalIntervals: edits.pedalIntervals } })
  expect(restored.version.measures[0]!.lyrics).toEqual(edits.lyrics[0])
  expect(source).toEqual(score())
})
