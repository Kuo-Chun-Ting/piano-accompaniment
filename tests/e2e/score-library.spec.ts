import { restoreJob } from './restoreJob'
import { expect, test } from '@playwright/test'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

test('test_score_library_when_scores_transcribed_then_shelf_lists_previews_renames_and_deletes_them', async ({ page }, testInfo) => {
  // Arrange: two finished transcriptions, resumed by this tab after an upload.
  for (const [id, title] of [['first', '安靜'], ['second', '楓']]) {
    const result = { ...buildAudioScoreFixture(), title }
    delete result.referenceAudio
    await page.route(`**/api/audio-scores/${id}`, route => route.fulfill({ json: { id, title, status: 'succeeded', stage: 'build-score', result } }))
  }
  for (const id of ['first', 'second']) {
    await restoreJob(page, id)
    await expect(page.locator('.score-system svg').first()).toBeVisible()
  }

  // Act
  await page.getByRole('button', { name: 'Scores' }).click()

  // Assert: newest first, each with a rendered page preview.
  const tiles = page.locator('[data-test=score-tile]')
  await expect(tiles.locator('.title')).toHaveText(['楓', '安靜'])
  await expect.poll(() => tiles.locator('img').evaluateAll(images =>
    images.map(image => (image as HTMLImageElement).naturalWidth > 0))).toEqual([true, true])
  await page.screenshot({ path: testInfo.outputPath('shelf.png') })

  // Act & Assert: a new name is kept after reload, moves the score first and titles the score page.
  await page.getByRole('button', { name: 'Rename 安靜' }).click({ force: true })
  await page.getByRole('textbox', { name: 'Score name' }).fill('安靜 (Live)')
  await page.screenshot({ path: testInfo.outputPath('rename.png') })
  await page.getByRole('textbox', { name: 'Score name' }).press('Enter')
  // The shelf lists the new name once the browser has stored it.
  await expect(tiles.locator('.title')).toHaveText(['安靜 (Live)', '楓'])
  await page.reload()
  await expect(tiles.locator('.title')).toHaveText(['安靜 (Live)', '楓'])
  await tiles.first().locator('.open').click()
  await expect(page.locator('.score-title h2')).toHaveText('安靜 (Live)')
  await page.getByRole('button', { name: 'Scores' }).click()

  // Act & Assert: deleting the last score returns to the upload card.
  for (const title of ['安靜 (Live)', '楓']) {
    await page.getByRole('button', { name: `Delete ${title}` }).click({ force: true })
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
  }
  await expect(tiles).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toBeDisabled()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toBeDisabled()
})
