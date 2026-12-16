import { restoreJob } from './restoreJob'
import { expect, test } from '../fixtures/site'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

test('test_reading_mode_when_turning_a_page_on_landscape_phone_then_shows_whole_line_and_returns_to_it', async ({ page }) => {
  // Arrange
  await page.setViewportSize({ width: 844, height: 390 })
  const result = buildAudioScoreFixture()
  for (const measure of result.version.measures) measure.lyrics = [{ startBeat: 1, text: '回家的路' }]
  await restoreJob(page, result)
  const rows = page.locator('.score-sheet:not([data-reading-neighbor] *) .system-row')
  await expect(rows.nth(1).locator('[data-layout-ready=true]')).toBeVisible()

  // Act & Assert
  await page.getByRole('button', { name: 'Reading mode' }).click()
  await expect(page.locator('.reading-page')).toHaveText(/^1 \/ \d+$/)
  await expect(rows.first()).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.reading-page')).toHaveText(/^2 \/ \d+$/)
  await expect(rows.first()).not.toBeInViewport({ ratio: 0.01 })
  await expect(rows.nth(1)).toBeInViewport({ ratio: 0.99 })
  await expect(rows.nth(1).locator('.vf-lyric-cue').first()).toBeInViewport({ ratio: 0.99 })

  await page.getByRole('button', { name: 'Exit reading mode' }).click()
  const controls = page.locator('[data-score-controls]')
  await expect(controls).toBeVisible()
  await expect.poll(async () => {
    const toolbar = (await controls.boundingBox())!
    const line = (await rows.nth(1).boundingBox())!
    return line.y >= toolbar.y + toolbar.height - 1 && line.y < 390
  }).toBe(true)
})
