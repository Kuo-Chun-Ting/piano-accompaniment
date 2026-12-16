import { restoreJob } from './restoreJob'
import { readFile } from 'node:fs/promises'
import { expect, test } from '../fixtures/site'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

test('test_scorePdf_when_downloaded_then_includes_final_lyric_and_keeps_score_usable', async ({ page }) => {
  // Arrange
  const result = buildAudioScoreFixture()
  const continuation = '副歌'.repeat(450)
  // Put the lyric beyond the first 12 measures used to draw the shelf thumbnail.
  const measures = result.version.measures
  const last = measures.length
  measures.push({ ...measures[0]!, index: last + 1, lyrics: [{ startBeat: 4.5, text: continuation }] })
  await restoreJob(page, result)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.evaluate(() => {
    const original = URL.createObjectURL.bind(URL)
    const exports: Promise<string>[] = []
    Object.assign(window, { exportedSystems: exports })
    URL.createObjectURL = blob => {
      if (blob instanceof Blob && blob.type.startsWith('image/svg+xml')) exports.push(blob.text())
      return original(blob)
    }
  })
  // Act
  const downloading = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'PDF' }).click()
  const download = await downloading
  // Assert
  const bytes = await readFile(await download.path())
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  const printedContinuation = await page.evaluate(async index => {
    const images = await Promise.all((window as unknown as { exportedSystems: Promise<string>[] }).exportedSystems)
    return images.map(image => {
      const svg = new DOMParser().parseFromString(image, 'image/svg+xml')
      return svg.querySelector(`.vf-lyric-cue[data-measure-index="${index}"]`)?.textContent ?? ''
    }).join('')
  }, last)
  expect(printedContinuation).toBe(continuation)
  await page.getByRole('button', { name: 'Edit score', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
})
