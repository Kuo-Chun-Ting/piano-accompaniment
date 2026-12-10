import { expect, test } from 'vitest'
import { resolveAppearance, toggleAppearance } from '../../../shared/ui/appearance'

test('test_resolveAppearance_when_choice_is_stored_then_uses_stored_choice', () => {
  // Act
  const result = resolveAppearance('dark', 'light')

  // Assert
  expect(result).toBe('dark')
})

test('test_resolveAppearance_when_stored_value_is_invalid_then_uses_system', () => {
  // Act
  const invalid = resolveAppearance('auto', 'dark')
  const missing = resolveAppearance(null, 'light')

  // Assert
  expect(invalid).toBe('dark')
  expect(missing).toBe('light')
})

test('test_toggleAppearance_when_result_differs_from_system_then_returns_value_to_store', () => {
  // Act
  const result = toggleAppearance('light', 'light')

  // Assert
  expect(result).toBe('dark')
})

test('test_toggleAppearance_when_result_matches_system_then_returns_null', () => {
  // Act
  const result = toggleAppearance('dark', 'light')

  // Assert
  expect(result).toBeNull()
})
