import { expect, test } from 'vitest'
import { forgetSong, placeBook, readPlaces } from '../../../shared/roll/rollPlaces'

test.each([
  ['an empty place', ['a', null, null], 'new', 1, ['a', 'new', null]],
  ['a taken place', ['a', 'b', 'c'], 'new', 1, ['a', 'new', 'c']],
  ['another place beside the piano', ['a', 'b', 'c'], 'a', 2, ['c', 'b', 'a']],
  ['its own place', ['a', 'b', 'c'], 'b', 1, ['a', 'b', 'c']],
])('test_placeBook_when_put_in_%s_then_keeps_every_book_once', (_, slots, id, index, expected) => {
  // Act & Assert
  expect(placeBook(slots, id, index)).toEqual(expected)
})

test.each([
  ['missing', null],
  ['broken', '{'],
  ['of another shape', '[1]'],
])('test_readPlaces_when_stored_text_is_%s_then_is_a_first_visit', (_, text) => {
  // Act & Assert
  expect(readPlaces(text)).toBeUndefined()
})

test('test_readPlaces_when_slots_have_wrong_length_or_types_then_keeps_the_valid_three', () => {
  // Act
  const places = readPlaces(JSON.stringify({ current: 'a', slots: ['a', 4, 'c', 'd'], beats: { a: 12, b: 'x' } }))

  // Assert
  expect(places?.slots).toEqual(['a', null, 'c'])
  expect(places?.beats).toEqual({ a: 12 })
  expect(places?.ribbons).toEqual({})
})

test('test_forgetSong_when_deleted_then_clears_its_place_ribbon_and_position', () => {
  // Arrange
  const places = { current: 'a', slots: ['b', 'a', null], openedAt: { a: 1, b: 2 }, beats: { a: 3 }, ribbons: { a: 22, b: 1 } }

  // Act
  const next = forgetSong(places, 'a')

  // Assert
  expect(next).toEqual({ current: undefined, slots: ['b', null, null], openedAt: { b: 2 }, beats: {}, ribbons: { b: 1 } })
})
