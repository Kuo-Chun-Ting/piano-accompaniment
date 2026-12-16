import { expect, test } from 'vitest'
import { createExampleId, isExampleId } from '../../../shared/score-library/scoreExamples'

test('test_createExampleId_when_opening_an_example_then_matches_its_stored_id', () => {
  // Arrange
  const storedId = 'example-greensleeves'

  // Act
  const id = createExampleId('greensleeves')

  // Assert
  expect(id).toBe(storedId)
  expect(isExampleId(id)).toBe(true)
})

test('test_isExampleId_when_prefix_appears_inside_an_id_then_returns_false', () => {
  // Arrange
  const id = 'my-example-unify'

  // Act & Assert
  expect(isExampleId(id)).toBe(false)
})
