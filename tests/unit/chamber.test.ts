import { expect, test } from 'vitest'
import { windowPart, twoFingerGesture, browseBooks, bookGesture, lightSegment, startsTurn, withinReach } from '../../shared/salon/chamber'

test('test_lightSegment_when_a_note_arrives_then_its_tip_meets_the_key_and_its_length_decays', () => {
  // Arrange
  const span = { start: 3, duration: 2 }
  // Act & Assert
  expect(lightSegment(span, 0)).toEqual([3, 4])
  expect(lightSegment(span, 3)).toEqual([0, 2])
  expect(lightSegment(span, 4.5)).toEqual([0, .5])
  expect(lightSegment(span, 5)).toBeNull()
  expect(lightSegment(span, -1)).toBeNull()
})

test('test_bookGesture_when_dragging_a_volume_then_only_a_drop_on_the_stand_opens_it', () => {
  // Arrange
  const overStand = true
  // Act & Assert
  expect(bookGesture(4, 2, false)).toBe('choose')
  expect(bookGesture(140, 120, overStand)).toBe('choose')
  expect(bookGesture(90, 250, false)).toBe('cancel')
  expect(bookGesture(-52, 3, false)).toBe('next')
  expect(bookGesture(63, -1, false)).toBe('previous')
})

test('test_browseBooks_when_one_position_is_on_the_stand_then_swiping_skips_it_without_reordering_slots', () => {
  // Arrange
  const order = [1, 2]
  // Act & Assert
  expect(browseBooks(order, 1)).toEqual([2, 1])
  expect(browseBooks([0, 1, 2], -1)).toEqual([2, 0, 1])
  expect(browseBooks([], -1)).toEqual([])
  expect(order).toEqual([1, 2])
})

test.each([
  ['shelf', false, 6, false],
  ['shelf', false, 7, true],
  ['Rocker', false, 20, true],
  ['tree', false, 20, true],
  ['Pencil', false, 20, true],
  ['band', false, 20, true],
  ['ribbon', false, 20, true],
  ['next', false, 24, false],
  ['next', true, 24, true],
  ['Lid', false, 36, false],
  ['Knob', true, 40, false],
  ['window', false, 45, false],
  ['book1', false, 80, false],
])('test_startsTurn_when_dragging_%s_in_orbit_%s_by_%i_pixels_then_respects_object_gestures', (target, orbit, distance, expected) => {
  // Act & Assert
  expect(startsTurn(target, orbit, distance, 0)).toBe(expected)
})

test('test_withinReach_when_at_the_piano_then_distant_objects_yield_to_the_camera', () => {
  const player = {x: .42, z: 3.22}
  const rear = {x: 1.6, z: -1.6}
  for (const part of ['Sash', 'Drape0', 'Drape3', 'Rocker', 'leaf1', 'key60', 'book0', 'Knob', 'Pull', 'Weight']) {
    expect(withinReach(part, player, rear)).toBe(false)
  }
  for (const part of ['Floor', 'Fringe', 'Carpet', 'shelf']) {
    expect(withinReach(part, player, rear)).toBe(true)
  }
  expect(withinReach('book1', player, {x: -1, z: .8})).toBe(true)
  expect(withinReach('Pull', player, {x: 1.12, z: .72})).toBe(true)
})

test('test_withinReach_when_approaching_the_window_then_the_whole_window_becomes_available_together', () => {
  for (const part of ['Sash', 'Drape0', 'Drape1', 'Drape2', 'Drape3']) {
    expect(withinReach(part, {x: 1.88, z: -.35}, {x: 3.35, z: -3.4})).toBe(true)
    expect(withinReach(part, {x: .8, z: 1.2}, {x: .8, z: -2.9})).toBe(false)
  }
})

test('test_startsTurn_when_dragging_across_the_window_then_only_horizontal_motion_adjusts_it', () => {
  for (const part of ['window', 'curtain']) {
    expect(startsTurn(part, false, 1, 5)).toBe(false)
    expect(startsTurn(part, false, 1, -10)).toBe(true)
    expect(startsTurn(part, false, -10, 1)).toBe(false)
    expect(startsTurn(part, true, -10, 1)).toBe(true)
  }
})

test('test_windowPart_when_only_the_edge_or_latch_is_reachable_then_the_rest_turns', () => {
  expect(windowPart('Drape0', .5, '', true)).toBe('orbit')
  expect(windowPart('Drape1', .96, '', true)).toBe('orbit')
  expect(windowPart('Drape0', .98, '', false)).toBe('approach')
  expect(windowPart('Drape1', .02, '', true)).toBe('curtain')
  // At the window the first visible pleat of the heavy fabric starts
  // behind the gauze. The control must reach that fold, not the next one.
  expect(windowPart('Drape1', .12, '', true)).toBe('curtain')
  expect(windowPart('Drape0', .88, '', true)).toBe('curtain')
  expect(windowPart('Drape1', .17, '', true)).toBe('orbit')
  expect(windowPart('Drape3', .12, '', true)).toBe('orbit')
  expect(windowPart('Drape2', .98, '', true)).toBe('curtain')
  expect(windowPart('Sash', 0, 'Glass', true)).toBe('orbit')
  expect(windowPart('Sash', 0, 'Brushed', false)).toBe('approach')
  expect(windowPart('Sash', 0, 'Patina', true)).toBe('window')
  expect(startsTurn('approach', false, 21, 0)).toBe(true)
})

test('test_twoFingerGesture_when_fingers_move_then_distinguishes_turn_from_zoom', () => {
  expect(twoFingerGesture(2, 1, 3)).toBeUndefined()
  expect(twoFingerGesture(8, 0, 16)).toBeUndefined()
  expect(twoFingerGesture(10, 4, 1)).toBe('turn')
  expect(twoFingerGesture(0, -12, 2)).toBe('turn')
  expect(twoFingerGesture(0, 1, -22)).toBe('zoom')
  expect(twoFingerGesture(0, 1, 22)).toBe('zoom')
})
