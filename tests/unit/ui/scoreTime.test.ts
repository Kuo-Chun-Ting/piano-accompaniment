import { expect, test } from 'vitest'
import { createI18n } from 'vue-i18n'
import { messages } from '../../../shared/ui/language'
import { formatScoreTime } from '../../../shared/ui/scoreTime'

const { t } = createI18n({ legacy: false, locale: 'en', messages }).global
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
  const label = formatScoreTime(updatedAt.toISOString(), now, 'en', t)

  // Assert
  expect(label).toBe(expected)
})
