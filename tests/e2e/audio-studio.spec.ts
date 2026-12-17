import { expect, test, type Page } from '../fixtures/site'
import { buildAudioWavFixture } from '../fixtures/audioScore'

async function openStudio(page: Page): Promise<void> {
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
}

test('test_audio_studio_when_tab_replaced_then_resumes_accepted_job_without_reupload', async ({ page, context, api }) => {
  test.setTimeout(90_000)
  // Arrange
  api.inference('bs-roformer-infer', 'hold')
  const shelf = await context.newPage()
  await openStudio(shelf)
  await openStudio(page)
  // Act
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: 'resume.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(2),
  })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Separating piano', { timeout: 20_000 })
  await expect(shelf.locator('.transcription-tile')).toContainText('Separating piano')
  await expect(shelf.getByRole('button', { name: 'New Score' })).toBeDisabled()
  await page.close()
  const next = await context.newPage()
  await next.goto('/')
  await expect(next.getByRole('status')).toContainText('Separating piano', { timeout: 20_000 })
  api.inference('bs-roformer-infer', 'release')
  // Assert
  await expect(next.locator('.score-title h2')).toHaveText('resume', { timeout: 60_000 })
  await expect(shelf.locator('[data-test=score-tile]')).toHaveText([/resume/])
  await expect(shelf.getByRole('button', { name: 'New Score' })).toBeEnabled()
  expect(api.jobs).toHaveLength(1)
  expect(await next.evaluate(() => localStorage.getItem('audio-score-job'))).toBeNull()
})
