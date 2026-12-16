import { expect, test } from '../fixtures/site'
import { buildAudioWavFixture } from '../fixtures/audioScore'

test('test_audio_studio_when_tab_replaced_then_resumes_accepted_job_without_reupload', async ({ page, context, api }) => {
  test.setTimeout(90_000)
  api.inference('bs-roformer-infer', 'hold')
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: 'resume.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(2),
  })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Separating piano', { timeout: 20_000 })
  // Act
  await page.close()
  const next = await context.newPage()
  await next.goto('/')
  // Assert
  await expect(next.getByRole('status')).toContainText('Separating piano', { timeout: 20_000 })
  api.inference('bs-roformer-infer', 'release')
  await expect(next.locator('.score-title h2')).toHaveText('resume', { timeout: 60_000 })
  expect(api.jobs).toHaveLength(1)
  expect(await next.evaluate(() => localStorage.getItem('audio-score-job'))).toBeNull()
})
