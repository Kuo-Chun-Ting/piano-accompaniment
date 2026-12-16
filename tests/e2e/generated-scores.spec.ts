import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseScoreData } from '../../shared/schemas/scoreData'
import { PIANO_AUDIO_FILE } from '../../shared/audio/referenceAudio'
import { buildAudioWavFixture } from '../fixtures/audioScore'
import { expect, test } from '../fixtures/site'
import { restoreJob } from './restoreJob'
import { expectScoreLayout } from './scoreLayout'

// Only audio:score:verify supplies local recordings. CI has no .audio-score directory.
for (const name of process.env.VERIFY_SCORE_NAMES?.split(',') ?? []) {
  test(`test_generatedScore_when_opening_${name}_then_renders_plays_and_seeks_original_piano`, async ({ page }) => {
    // Arrange
    const directory = join('.audio-score', name)
    const score = parseScoreData(JSON.parse(await readFile(join(directory, 'score.json'), 'utf8')))
    const piano = await readFile(join(directory, PIANO_AUDIO_FILE))
    const sample = buildAudioWavFixture(1)
    await page.route('https://cdn.jsdelivr.net/**/*.mp3', route => route.fulfill({ contentType: 'audio/wav', body: sample }))

    // Act & Assert
    await restoreJob(page, score, piano)
    await expect(page.locator('.score-title h2')).toHaveText(name)
    await expect(page.locator('.score-system[data-layout-ready=true] svg .vf-stave')).toHaveCount(score.version.measures.length * 2)
    await expect(page.locator('.vf-stavenote').first()).toBeVisible()
    await expectScoreLayout(page)

    const source = page.getByLabel('Playback source', { exact: true })
    await expect(source).toContainText('Score')
    const progress = page.getByLabel('Playback progress')
    const position = async () => Number(await progress.inputValue())
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect.poll(position).toBeGreaterThan(0.01)

    await page.locator('.system-row').nth(1).click()
    const secondLine = page.getByLabel('Score line 2 progress')
    await expect.poll(async () => Number(await secondLine.inputValue())).toBeGreaterThan(0.4)

    await source.click()
    await page.getByRole('menuitemradio', { name: 'Original Piano' }).click()
    await expect(source).toContainText('Original Piano')
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    await progress.fill('0.5')
    await progress.dispatchEvent('change')
    await expect.poll(position).toBeGreaterThan(0.51)
    expect(await position()).toBeLessThan(0.6)
  })
}
