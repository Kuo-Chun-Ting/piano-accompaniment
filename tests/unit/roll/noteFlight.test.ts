import { expect, test } from 'vitest'
import { readTurn } from '../../../shared/roll/noteFlight'

test.each([
  ['roll', 0, { roll: 1, light: 0, ink: 0, first: 0, last: 0 }],
  ['score', 1, { roll: 0, light: 1, ink: 1, first: 1, last: 1 }],
])('test_readTurn_when_turn_rests_on_the_%s_then_shows_only_that_side', (_, progress, expected) => {
  // Act
  const { roll, light, ink, flight } = readTurn(progress)

  // Assert
  expect({ roll, light, ink, first: flight(0), last: flight(1) }).toEqual(expected)
})

test('test_readTurn_when_last_note_lands_then_only_afterwards_the_score_appears', () => {
  // Act
  const { roll, light, ink, flight, sparks } = readTurn(0.74)

  // Assert
  expect(flight(1)).toBe(1)
  expect({ roll, light, ink, sparks }).toEqual({ roll: 0, light: 0, ink: 0, sparks: 1 })
})
