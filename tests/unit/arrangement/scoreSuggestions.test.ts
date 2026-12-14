import { expect, test } from 'vitest'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'
import { analyzeScore, transposeVersion } from '../../../shared/arrangement/transpose'
import { applyNotation, mergeEdits } from '../../../shared/score-library/scoreDocument'
import { resolveEdits, mergeRepeat } from '../../../shared/score-editing/suggestions'
import { editNote, noteSpans } from '../../../shared/score-editing/notes'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'
import { parseViewerData } from '../../../tools/audio-score-viewer/viewerData'
import type { ScoreVersion } from '../../../shared/arrangement/types'

function score(): ScoreVersion {
  const data = buildAudioScoreFixture()
  data.version.keySignature = 'C'
  data.version.pedalIntervals = [{ startBeatOffset: 3.96, endBeatOffset: 6 }]
  data.version.suggestions = [
    { kind: 'pitch', at: 0, id: 'a', staff: 'treble', pitch: 'C4', candidates: ['B3','C#4'], chord: 'G/B' },
    { kind: 'repeat', at: 4, id: 'b', staff: 'treble', pitch: 'C4' },
    { kind: 'pedal', at: 4, start: 3.96, end: 6, chord: 'F', id: 'c' },
  ]
  return parseViewerData(data).version
}

test('test_transposeVersion_when_score_has_suggestions_then_moves_candidates_and_chords_but_keeps_identity', () => {
  // Arrange
  const source = score()
  // Act
  const display = transposeVersion(source, 2, analyzeScore(source, 'C'))
  // Assert
  expect(display.suggestions).toMatchObject([
    { id: 'a', staff: 'treble', pitch: 'D4', candidates: ['C#4', 'D#4'], chord: 'A/C#' },
    { id: 'b', at: 4, pitch: 'D4' }, { id: 'c', chord: 'G' },
  ])
  expect(source.suggestions?.[0]).toMatchObject({ pitch: 'C4' })
})

test('test_mergeEdits_when_reviews_are_skipped_in_separate_sessions_then_keeps_earlier_decisions', () => {
  // Arrange
  const version = score()
  // Act
  const saved = mergeEdits({ reviewed: ['b'] }, { reviewed: ['a'] })
  // Assert
  expect(applyNotation(version, saved).suggestions?.map(s => s.id)).toEqual(['c'])
  expect(version.suggestions).toHaveLength(3)
})

test('test_resolveEdits_when_note_or_pedal_is_edited_then_only_retains_relevant_suggestions', () => {
  // Arrange
  const version = score()
  const first = noteSpans(version).find(n => n.start === 0 && n.pitch === 'C4')!
  // Act
  const change = resolveEdits(version, { ...editNote(version, first, null), pedalIntervals: [] })
  // Assert
  expect(applyNotation(version, change).suggestions?.map(s => s.id)).toEqual(['b'])
  expect(resolveEdits(version, { title: 'Evening' })).toEqual({ title: 'Evening' })
})

test('test_mergeRepeat_when_same_pitch_touches_across_bars_then_extends_first_press_without_losing_other_voices', () => {
  // Arrange
  const version = score()
  const repeated = noteSpans(version).find(n => n.start === 4 && n.pitch === 'C4')!
  // Act
  const edits = mergeRepeat(version, repeated)!
  const result = applyNotation(version, resolveEdits(version, edits))
  // Assert
  expect(noteSpans(result).filter(n => n.start < 8 && n.pitch === 'C4')).toMatchObject([{ start: 0, duration: 8 }])
  expect(noteSpans(result).filter(n => n.pitch === 'C3')).toEqual(noteSpans(version).filter(n => n.pitch === 'C3'))
  expect(buildPlaybackSchedule(result, 60).events.filter(e => e.pitches.includes('C4') && e.startSeconds < 8)).toHaveLength(1)
  expect(result.suggestions?.some(s => s.id === 'b')).toBe(false)
})

test('test_mergeRepeat_when_previous_press_does_not_touch_then_preserves_rest', () => {
  // Arrange
  const version = score()
  const note = noteSpans(version).find(n => n.pitch === 'C4' && n.start === 4)!
  const prior = { ...note, start: 0 }
  // Act
  const shortened = applyNotation(version, editNote(version, prior, { ...prior, duration: 2 }))
  // Assert
  expect(mergeRepeat(shortened, note)).toBeUndefined()
})
