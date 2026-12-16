import { restoreJob } from './restoreJob'
import { expect, test, type Page } from '../fixtures/site'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

async function exportDraft(page: Page): Promise<string> {
  await restoreJob(page)
  await button(page, 'Edit score').click()
  await button(page, 'Bar 1, beat 1.5').click()
  await page.getByLabel('Lyrics for bar 1, beat 1.5', { exact: true }).fill('草稿')
  const download = page.waitForEvent('download')
  await button(page, 'Export').click()
  await page.getByRole('menuitem', { name: 'Score' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Audio Fixture.score.json')
  await expect(button(page, 'Save')).toBeVisible()
  const path = test.info().outputPath(file.suggestedFilename())
  await file.saveAs(path)
  return path
}

test('test_scoreFile_when_opened_in_another_browser_then_restores_draft_and_audio_without_server', async ({ newPage, page }) => {
  // Arrange
  const path = await exportDraft(page)
  const recipient = await newPage({ viewport: { width: 390, height: 844 } })
  const requests: string[] = []
  await recipient.route(/\/api\/|piano\.(wav|flac)/, route => {
    requests.push(route.request().url())
    return route.abort()
  })
  await recipient.addInitScript(() => {
    const NativeAudio = window.Audio
    window.Audio = class extends NativeAudio {
      constructor(src?: string) { super(src); Reflect.set(window, '__testAudio', this) }
    }
  })
  await recipient.goto('/')
  await recipient.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const control = (name: string) => button(recipient, name)
  const picker = recipient.locator('input[accept*=json]')
  // Act & Assert
  await picker.setInputFiles(path)
  await recipient.getByRole('dialog').getByRole('button', { name: 'Import' }).click()
  await recipient.locator('[data-test=score-tile] .open').first().click()
  const field = recipient.getByLabel('Lyrics for bar 1, beat 1.5', { exact: true })
  await expect(field).toHaveText('草稿')
  await field.fill('續寫')
  await control('Save').click()
  await expect(control('Edit score')).toBeVisible()
  await recipient.reload()
  await expect(recipient.locator('.vf-lyric-cue').first()).toContainText('續寫')
  await recipient.getByLabel('Playback source', { exact: true }).click()
  await recipient.getByRole('menuitemradio', { name: 'Original Piano' }).click()
  await control('Play').click()
  await expect(control('Pause')).toBeVisible()
  const progress = recipient.getByLabel('Playback progress')
  await progress.fill('0.75')
  await progress.dispatchEvent('change')
  await expect.poll(() => recipient.evaluate(() => (Reflect.get(window, '__testAudio') as HTMLAudioElement).currentTime)).toBeGreaterThanOrEqual(20)
  expect(requests).toEqual([])
  await recipient.close()
})
