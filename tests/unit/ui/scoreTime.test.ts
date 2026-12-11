import { expect, test } from 'vitest'
import { formatScoreTime } from '../../../shared/ui/scoreTime'

const now = new Date(2026, 11, 11, 15, 30)

test.each([
  [new Date(2026, 11, 11, 15, 29, 40), 'Just now'],
  [new Date(2026, 11, 11, 15, 20), '10 min ago'],
  [new Date(2026, 11, 11, 9, 0), '6 hr ago'],
  [new Date(2026, 11, 10, 23, 0), 'Yesterday'],
  [new Date(2026, 11, 3, 12, 0), 'Dec 3'],
  [new Date(2025, 0, 5, 12, 0), 'Jan 5, 2025'],
])('test_formatScoreTime_when_updated_at_%s_then_returns_%s', (updatedAt, expected) => {
  // Act
  const label = formatScoreTime(updatedAt.toISOString(), now)

  // Assert
  expect(label).toBe(expected)
})
