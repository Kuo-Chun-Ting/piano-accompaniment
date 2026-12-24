import { expect, test } from 'vitest'
import { keyWindow, pressedAt, soundingAt, upcomingAfter } from '../../../shared/roll/keyboard'
import type { Hole } from '../../../shared/roll/rollNotes'

function buildHole(midi: number, start: number, end = start + 1): Hole {
  return { id: `${midi}:${start}`, midi, staff: midi < 60 ? 'bass' : 'treble', start, end }
}

const C2 = 36
const C4 = 60
const E4 = 64
const C6 = 84

test.each([
  ['at the attack', 4, [C4]],
  ['a rounding error before the attack', 4 - 1e-9, [C4]],
  ['while held', 5.5, [C4]],
  ['when released', 6, []],
])('test_soundingAt_when_read_%s_then_finds_pressed_keys', (_, beat, expected) => {
  // Arrange
  const holes = [buildHole(C4, 4, 6)]

  // Act & Assert
  expect(soundingAt(holes, beat).map(hole => hole.midi)).toEqual(expected)
})

test.each([
  ['held', 0.5, [C4, E4]],
  ['about to be repeated', 0.95, [E4]],
  ['struck again', 1, [C4]],
  ['about to end without a repeat', 1.95, [C4]],
])('test_pressedAt_when_key_is_%s_then_lifts_only_between_repeats', (_, beat, expected) => {
  // Arrange
  const holes = [buildHole(C4, 0), buildHole(E4, 0), buildHole(C4, 1)]

  // Act & Assert
  expect(pressedAt(holes, beat).map(hole => hole.midi)).toEqual(expected)
})

test.each([
  ['not started', undefined, [C4]],
  ['on the first note', 0, [C2, E4]],
  ['before a long rest', 2, []],
])('test_upcomingAfter_when_%s_then_finds_the_next_chord_nearby', (_, beat, expected) => {
  // Arrange
  const holes = [buildHole(C4, 0), buildHole(C2, 2), buildHole(E4, 2), buildHole(C6, 12)]

  // Act & Assert
  expect(upcomingAfter(holes, beat).map(hole => hole.midi)).toEqual(expected)
})

test('test_keyWindow_when_notes_stay_inside_then_does_not_move', () => {
  // Arrange
  const holes = [buildHole(C4, 0), buildHole(E4, 8)]
  const first = keyWindow(holes, 0)

  // Act
  const next = keyWindow(holes, 2, first)

  // Assert
  expect(first.whites).toBe(21)
  expect(next).toBe(first)
})

test('test_keyWindow_when_hands_are_far_apart_then_widens_to_show_both', () => {
  // Arrange: C2 is white key 9 and C6 is white key 37, counted from A0.
  const holes = [buildHole(C2, 0), buildHole(C6, 0)]

  // Act
  const { start, whites } = keyWindow(holes, 0)

  // Assert
  expect(start).toBeLessThanOrEqual(9)
  expect(start + whites).toBeGreaterThanOrEqual(38)
  expect(start + whites).toBeLessThanOrEqual(52)
})

test('test_keyWindow_when_bars_are_silent_then_keeps_the_last_window', () => {
  // Arrange
  const previous = { start: 14, whites: 21 }

  // Act & Assert
  expect(keyWindow([buildHole(C6, 40)], 0, previous)).toBe(previous)
})
