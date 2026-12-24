import { expect, test } from 'vitest'
import type { ScoreEvent, ScoreNote, ScoreVersion } from '../../../shared/arrangement/types'
import { createPerformance, type PerformanceState } from '../../../shared/audio/performanceState'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'

function buildBar(index: number, events: [startBeat: number, notes: ScoreNote[]][]): ScoreVersion['measures'][number] {
  return { index, lyrics: [], staves: [{ id: 'treble', clef: 'treble', voices: [{ id: '1', events: events.map(([startBeat, notes]) => ({ startBeat, durationBeats: 1, notes })) }] }] }
}
/** G4 is struck at beats 2 and 3. Bb4 is held over the barline until beat 5. */
const version: ScoreVersion = {
  measures: [
    buildBar(0, [[3, [{ pitch: 'G4' }]], [4, [{ pitch: 'G4' }, { pitch: 'Bb4', tieToNext: true }]]]),
    buildBar(1, [[1, [{ pitch: 'Bb4', tieFromPrevious: true }]]]),
  ],
  pedalIntervals: [{ startBeatOffset: 3.5, endBeatOffset: 6 }],
}
const G4 = 67
const B_FLAT4 = 70

function readKeys(state: PerformanceState | undefined) {
  return { measureIndex: state?.measureIndex, sounding: state?.sounding.map(hole => hole.midi), pressed: state?.pressed.map(hole => hole.midi), pedal: state?.pedal }
}

test.each([
  ['on a chord', 3, { measureIndex: 0, sounding: [G4, B_FLAT4], pressed: [G4, B_FLAT4], pedal: false }],
  ['on a tied note after the barline', 4, { measureIndex: 1, sounding: [B_FLAT4], pressed: [B_FLAT4], pedal: true }],
  ['just before a repeated note', 2.9, { measureIndex: 0, sounding: [G4], pressed: [], pedal: false }],
  ['after the last key with the pedal down', 5, { measureIndex: 1, sounding: [], pressed: [], pedal: true }],
  ['when the pedal comes up', 6, { measureIndex: 1, sounding: [], pressed: [], pedal: false }],
  ['a rounding error before the barline', 4 - 1e-9, { measureIndex: 1, sounding: [B_FLAT4], pressed: [B_FLAT4], pedal: true }],
  ['at the end of the song', 8, { measureIndex: 1, sounding: [], pressed: [], pedal: false }],
])('test_createPerformance_when_%s_then_reads_notes_keys_and_pedal_together', (_, beat, expected) => {
  // Arrange
  const perform = createPerformance(version)

  // Act
  const state = perform(beat)

  // Assert
  expect(readKeys(state)).toEqual(expected)
  expect(state.beat).toBe(beat)
})

test('test_createPerformance_when_paper_passed_a_key_then_presses_it_without_sounding_it', () => {
  // Arrange
  const perform = createPerformance(version)
  const [passed] = perform(2).sounding

  // Act
  const state = perform(4.5, [passed!])

  // Assert
  expect(readKeys(state)).toEqual({ measureIndex: 1, sounding: [B_FLAT4], pressed: [B_FLAT4, G4], pedal: true })
})

function playA4(startBeat: number, durationBeats: number, tie: Omit<ScoreNote, 'pitch'> = {}): ScoreEvent {
  return { startBeat, durationBeats, notes: [{ pitch: 'A4', ...tie }] }
}
function buildVoices(...bars: ScoreEvent[][][]): ScoreVersion {
  return { measures: bars.map((voices, index) => ({
    index, lyrics: [], staves: [{ id: 'treble', clef: 'treble', voices: voices.map((events, voice) => ({ id: String(voice), events })) }],
  })) }
}

test.each([
  // The second voice also plays A4 earlier in the bar, and carries the tie of the first voice over the barline.
  { condition: 'another_voice_continues_the_tie', attacks: [[0, 1], [2, 5]],
    score: buildVoices([[playA4(3, 2, { tieToNext: true })], [playA4(1, 1)]], [[], [playA4(1, 1, { tieFromPrevious: true })]]) },
  { condition: 'tied_notes_do_not_touch', attacks: [[0, 1], [2, 3]],
    score: buildVoices([[playA4(1, 1, { tieToNext: true }), playA4(3, 1, { tieFromPrevious: true })]]) },
])('test_createPerformance_when_notes_are_tied_then_holds_the_key_exactly_as_the_score_sounds ($condition)', ({ score, attacks }) => {
  // Arrange
  const perform = createPerformance(score)
  const beats = Array.from({ length: score.measures.length * 80 }, (_, i) => i / 20)

  // Act: at 60 beats a minute a second is a beat.
  const heard = buildPlaybackSchedule(score, 60).events.map(({ startSeconds, durationSeconds }) => [startSeconds, startSeconds + durationSeconds])
  const held = beats.filter(beat => perform(beat).pressed.length)

  // Assert
  expect(heard).toEqual(attacks)
  expect(held).toEqual(beats.filter(beat => attacks.some(([start, end]) => start! <= beat && beat < end!)))
})
