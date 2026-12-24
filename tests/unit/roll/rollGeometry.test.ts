import { expect, test } from 'vitest'
import { holeRect, placeRoll, wrapPaper } from '../../../shared/roll/rollGeometry'
import type { Hole } from '../../../shared/roll/rollNotes'

const PLACE = placeRoll({ ceiling: 100, line: 600, keys: { left: 80, width: 1040 } })
const KEY = 20

function buildHole(change: Partial<Hole> = {}): Hole {
  return { id: 'treble:C4:8', midi: 60, staff: 'treble', start: 8, end: 10, ...change }
}

test('test_holeRect_when_note_is_due_then_its_front_edge_meets_the_bar_above_its_key', () => {
  // Act
  const rect = holeRect(buildHole(), 8, PLACE)!

  // Assert: C4 is the 24th white key.
  expect(rect.y + rect.height).toBe(600)
  expect(rect.x + rect.width / 2).toBeCloseTo(80 + 23.5 * KEY)
})

test('test_holeRect_when_keys_repeat_then_leaves_paper_between_them', () => {
  // Arrange
  const first = holeRect(buildHole({ start: 8, end: 9 }), 8, PLACE)!
  const second = holeRect(buildHole({ start: 9, end: 10 }), 8, PLACE)!

  // Assert
  expect(first.y).toBeGreaterThan(second.y + second.height)
})

test.each([
  ['already played', { start: 2, end: 4 }],
  ['still on the spool', { start: 40, end: 42 }],
])('test_holeRect_when_note_is_%s_then_is_not_on_the_paper', (_, change) => {
  // Act & Assert
  expect(holeRect(buildHole(change), 8, PLACE)).toBeNull()
})

test('test_wrapPaper_when_paper_turns_over_the_spool_then_its_length_never_jumps', () => {
  // Arrange
  const { spool } = PLACE
  const height = (offset: number) => wrapPaper(600 - spool.y + offset, PLACE)

  // Act & Assert: the paper leaves the spool where it is closest to the viewer.
  expect(height(0)).toBeCloseTo(600 - spool.y)
  expect(height(-10)).toBeCloseTo(600 - spool.y - 10)
  expect(height(1) - height(0)).toBeCloseTo(1, 1)
  expect(height(spool.radius)).toBeCloseTo(600 - spool.y + spool.radius * Math.PI / 2)
})
