import { expect, test } from 'vitest'
import { beatToX, readAnchors, xToBeat } from '../../../shared/roll/playhead'

const bars = [
  { start: 0, left: 80, right: 300 },
  { start: 4, left: 314, right: 500 },
]

test('test_readAnchors_when_chord_heads_are_displaced_then_uses_the_shared_column', () => {
  // Arrange: a second pushes one head of the chord to the right.
  const heads = [{ beat: 0, x: 100 }, { beat: 0, x: 111 }, { beat: 0, x: 100 }, { beat: 4, x: 330 }]

  // Act
  const anchors = readAnchors(heads, bars)

  // Assert
  expect(anchors).toEqual([{ beat: 0, x: 100 }, { beat: 4, x: 330 }, { beat: 8, x: 500 }])
})

test('test_readAnchors_when_bar_starts_with_a_rest_then_starts_at_the_bar', () => {
  // Act
  const anchors = readAnchors([{ beat: 2, x: 200 }], bars)

  // Assert
  expect(anchors.slice(0, 3)).toEqual([{ beat: 0, x: 80 }, { beat: 2, x: 200 }, { beat: 4, x: 314 }])
})

test.each([
  ['on a note', 2, 200],
  ['in a long note', 3, 257],
  ['before the row', -1, 80],
  ['after the row', 9, 500],
])('test_beatToX_when_beat_is_%s_then_places_the_line', (_, beat, expected) => {
  // Arrange
  const anchors = readAnchors([{ beat: 2, x: 200 }], bars)

  // Act & Assert
  expect(beatToX(anchors, beat)).toBe(expected)
})

test('test_xToBeat_when_line_is_dropped_then_returns_the_beat_it_was_drawn_for', () => {
  // Arrange
  const anchors = readAnchors([{ beat: 2, x: 200 }, { beat: 5, x: 400 }], bars)

  // Act
  const beats = [0, 1.5, 3, 4.25, 8].map(beat => xToBeat(anchors, beatToX(anchors, beat)))

  // Assert
  for (const [index, beat] of [0, 1.5, 3, 4.25, 8].entries()) expect(beats[index]).toBeCloseTo(beat)
})
