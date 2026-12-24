import { expect, test } from 'vitest'
import { findScores, readStrip, sortScores } from '../../../shared/roll/rollShelf'
import type { Hole } from '../../../shared/roll/rollNotes'

test.each([
  ['', ['楓', 'Unify', 'Gymnopédie No. 1']],
  ['  UNI ', ['Unify']],
  ['gymnopedie', ['Gymnopédie No. 1']],
  ['ｕｎｉｆｙ', ['Unify']],
  ['安靜', []],
])('test_findScores_when_searching_%s_then_keeps_matching_titles_in_order', (query, expected) => {
  // Arrange
  const scores = ['楓', 'Unify', 'Gymnopédie No. 1'].map(title => ({ title }))

  // Act
  const found = findScores(scores, query)

  // Assert
  expect(found.map(score => score.title)).toEqual(expected)
})

test.each([
  ['recent', ['b', 'c', 'a']],
  ['title', ['a', 'c', 'b']],
] as const)('test_sortScores_when_ordered_by_%s_then_uses_last_opening_or_name', (order, expected) => {
  // Arrange: c was never opened, so its last change counts.
  const scores = [
    { id: 'a', title: 'Etude', updatedAt: '2026-12-05T00:00:00Z' },
    { id: 'b', title: 'Waltz', updatedAt: '2026-12-01T00:00:00Z' },
    { id: 'c', title: 'Unify', updatedAt: '2026-12-04T00:00:00Z' },
  ]
  const openedAt = { a: Date.parse('2026-12-02T00:00:00Z'), b: Date.parse('2026-12-06T00:00:00Z') }

  // Act
  const sorted = sortScores(scores, order, openedAt, 'en')

  // Assert
  expect(sorted.map(score => score.id)).toEqual(expected)
})

test('test_readStrip_when_song_has_two_hands_then_draws_time_across_and_pitch_upwards', () => {
  // Arrange
  const holes: Hole[] = [
    { id: 'low', midi: 48, staff: 'bass', start: 0, end: 2 },
    { id: 'high', midi: 72, staff: 'treble', start: 4, end: 8 },
  ]

  // Act
  const strip = readStrip(holes, 8)

  // Assert
  expect(strip.bass).toBe('M0 90H24.6')
  expect(strip.treble).toBe('M50 10H99.6')
})

test('test_readStrip_when_song_has_no_notes_then_is_blank', () => {
  // Act
  const strip = readStrip([], 4)

  // Assert
  expect(strip).toEqual({ treble: '', bass: '' })
})
