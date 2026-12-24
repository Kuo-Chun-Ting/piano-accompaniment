import { expect, test } from 'vitest'
import { crossedHoles, isNotehead, keyX, readHeads, readHoles, readPhrases, type Hole } from '../../../shared/roll/rollNotes'
import type { ScoreEvent, ScoreLyricCue, ScoreVersion } from '../../../shared/arrangement/types'

function buildVersion(...bars: { treble: ScoreEvent[], bass?: ScoreEvent[], lyrics?: ScoreLyricCue[] }[]): ScoreVersion {
  return {
    measures: bars.map(({ treble, bass = [], lyrics = [] }, index) => ({
      index: index + 1, lyrics,
      staves: [
        { id: 'treble', clef: 'treble', voices: [{ id: '1', events: treble }] },
        { id: 'bass', clef: 'bass', voices: [{ id: '1', events: bass }] },
      ],
    })),
  }
}

function buildHole(midi: number, start = 0): Hole {
  return { id: String(midi) + start, midi, staff: 'treble', start, end: start + 1 }
}

test('test_readHoles_when_note_is_tied_over_the_bar_then_is_one_press_with_two_heads', () => {
  // Arrange
  const version = buildVersion(
    { treble: [{ startBeat: 3, durationBeats: 2, notes: [{ pitch: 'C4', tieToNext: true }] }] },
    { treble: [{ startBeat: 1, durationBeats: 1, notes: [{ pitch: 'C4', tieFromPrevious: true }] }] },
  )

  // Act
  const holes = readHoles(version)
  const heads = [0, 1].flatMap(bar => readHeads(version, holes, bar))

  // Assert
  expect(holes).toEqual([{ id: 'treble:C4:2', midi: 60, staff: 'treble', start: 2, end: 5 }])
  expect(heads).toEqual([{ hole: 'treble:C4:2', at: 2 }, { hole: 'treble:C4:2', at: 4 }])
})

test('test_readHeads_when_bar_has_both_staves_then_lists_treble_before_bass', () => {
  // Arrange
  const version = buildVersion({
    treble: [{ startBeat: 1, durationBeats: 4, notes: [{ pitch: 'E4' }, { pitch: 'G4' }] }],
    bass: [{ startBeat: 1, durationBeats: 2, notes: [] }, { startBeat: 3, durationBeats: 2, notes: [{ pitch: 'C3' }] }],
  })

  // Act
  const heads = readHeads(version, readHoles(version), 0)

  // Assert
  expect(heads.map(head => head.hole)).toEqual(['treble:E4:0', 'treble:G4:0', 'bass:C3:2'])
})

test.each([
  ['whole head', '\u{E0A2}', true],
  ['black head', '\u{E0A4}', true],
  ['quarter rest', '\u{E4E5}', false],
  ['nothing', '', false],
])('test_isNotehead_when_glyph_is_%s_then_tells_notes_from_rests', (_, glyph, expected) => {
  // Act & Assert
  expect(isNotehead(glyph)).toBe(expected)
})

test('test_keyX_when_keys_are_black_then_sit_off_centre_as_on_a_real_piano', () => {
  // Arrange
  const range = { low: 48, high: 96, whites: 29 }

  // Act
  const [c, cSharp, d, dSharp, e] = [48, 49, 50, 51, 52].map(midi => keyX(midi, range))

  // Assert
  expect([c, d, e]).toEqual([-14, -13, -12])
  expect(cSharp).toBeCloseTo(-13.59)
  expect(dSharp).toBeCloseTo(-12.41)
})

test('test_readPhrases_when_words_pause_or_start_a_sentence_then_begins_a_new_line', () => {
  // Arrange
  const words = (...cues: [number, string][]): ScoreLyricCue[] => cues.map(([startBeat, text]) => ({ startBeat, text }))
  const version = buildVersion(
    { treble: [], lyrics: words([1, 'See'], [2, 'me'], [4, 'now']) },
    { treble: [], lyrics: words([1, 'Falling'], [2, 'down']) },
  )

  // Act
  const lines = readPhrases(version).map(phrase => ({ start: phrase.start, text: phrase.words.map(word => word.text).join(' ') }))

  // Assert
  expect(lines).toEqual([{ start: 0, text: 'See me' }, { start: 3, text: 'now' }, { start: 4, text: 'Falling down' }])
})

test.each([
  ['forwards', 0.5, 2, [1, 2]],
  ['backwards', 2, 0.5, [1, 2]],
  ['nowhere', 1, 1, []],
  ['on_from_a_note', 1 - 1e-12, 2 - 1e-12, [2]],
  ['back_from_a_note', 2 - 1e-12, 1 - 1e-12, [2]],
])('test_crossedHoles_when_paper_moves_%s_then_finds_presses_passed', (_, from, to, expected) => {
  // Arrange
  const holes = [0, 1, 2, 3].map(start => buildHole(60, start))

  // Act
  const crossed = crossedHoles(holes, from, to)

  // Assert
  expect(crossed.map(hole => hole.start)).toEqual(expected)
})
