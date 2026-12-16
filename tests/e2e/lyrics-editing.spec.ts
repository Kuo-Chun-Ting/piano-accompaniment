import { expect, test } from '../fixtures/site'
import { restoreJob } from './restoreJob'

test('test_lyrics_when_long_line_reflows_then_saves_correct_beats_and_recovers_unsaved_text', async ({ page }) => {
  // Arrange
  await restoreJob(page)
  const edit = page.getByRole('button', { name: 'Edit score', exact: true })
  const long = 'We could leave the lights on tonight'
  const first = page.getByRole('textbox', { name: 'Lyrics for bar 1, beat 4.5', exact: true })
  const next = page.getByRole('textbox', { name: 'Lyrics for bar 6, beat 1', exact: true })

  // Act & Assert
  await edit.click()
  await page.getByRole('button', { name: 'Bar 1, beat 4.5', exact: true }).click()
  await first.fill(long)
  await page.getByRole('button', { name: 'Bar 6, beat 1', exact: true }).click()
  await expect(next).toBeFocused()
  await page.keyboard.type('next')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(edit).toBeVisible()
  await page.reload()
  await edit.click()
  await expect(first).toHaveText(long)
  await expect(next).toHaveText('next')

  await next.fill('未儲存')
  await page.reload()
  await expect(next).toHaveText('未儲存')
})
