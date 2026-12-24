import { expect, test } from 'vitest'
import { scaleMarks } from '../../../shared/roll/clipScale'

test.each([
  ['a wide page', 220, 700, [0, 15, 30], 15],
  ['a phone', 220, 260, [0, 60, 120, 180], 60],
  ['a short video', 12, 700, [0, 1, 2], 13],
])('test_scaleMarks_when_shown_on_%s_then_leaves_room_for_the_numbers', (_, duration, width, first, count) => {
  // Act
  const marks = scaleMarks(duration, width)

  // Assert
  expect(marks.slice(0, first.length)).toEqual(first)
  expect(marks.length).toBeLessThanOrEqual(count)
  expect(marks.at(-1)).toBeLessThanOrEqual(duration)
})

test('test_scaleMarks_when_width_is_unknown_then_shows_nothing', () => {
  // Act & Assert
  expect(scaleMarks(220, 0)).toEqual([])
})
