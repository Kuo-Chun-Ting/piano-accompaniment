import { restoreJob } from './restoreJob'
import { expect, test } from '@playwright/test'
import { buildAudioScoreFixture, readPianoFlac } from '../fixtures/audioScore'
import { SCORE_SYSTEM_LAYOUT } from '../../shared/ui/scoreLayout'

// The bass staff's bottom line: VexFlow leaves four line spaces of 10px above a staff's top line.
const BASS_BOTTOM_LINE = SCORE_SYSTEM_LAYOUT.bassStaveY + 80
const TREBLE_TOP_LINE = SCORE_SYSTEM_LAYOUT.trebleStaveY + 40

test('test_score_spacing_when_notes_stay_inside_the_staves_then_screen_and_pdf_lines_end_close_to_the_drawn_notes', async ({ page }) => {
  // Arrange: whole notes inside the staves, under a pedal mark, with no lyrics.
  const result = buildAudioScoreFixture()
  result.version.pedalIntervals = [{ startBeatOffset: 0, endBeatOffset: 4 }]
  await page.addInitScript(() => {
    const exports: Promise<string>[] = []
    Object.assign(window, { exportedSystems: exports })
    const original = URL.createObjectURL.bind(URL)
    URL.createObjectURL = blob => {
      if (blob instanceof Blob && blob.type.startsWith('image/svg+xml')) exports.push(blob.text())
      return original(blob)
    }
  })
  await page.route('**/piano.flac', route => route.fulfill({ contentType: 'audio/flac', body: readPianoFlac() }))
  await page.route('**/api/audio-scores/spacing', route => route.fulfill({ json: { id: 'spacing', status: 'succeeded', title: result.title, result } }))
  await restoreJob(page, 'spacing')
  await expect(page.locator('.score-system[data-layout-ready=true]').first()).toBeVisible()

  // Act
  const pedalTop = await page.locator('.score-system').first().evaluate(system =>
    system.querySelector<SVGGraphicsElement>('.vf-pedal-marking')!.getBBox().y)
  await page.evaluate(() => { (window as unknown as { exportedSystems: Promise<string>[] }).exportedSystems.length = 0 })
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: 'PDF' }).click()
  await downloading
  const printed = await page.evaluate(async () => {
    const [svg] = await Promise.all((window as unknown as { exportedSystems: Promise<string>[] }).exportedSystems)
    const [, top, , height] = new DOMParser().parseFromString(svg!, 'image/svg+xml').documentElement.getAttribute('viewBox')!.split(' ').map(Number)
    return { top: top!, bottom: top! + height! }
  })

  // Assert: the pedal mark sits just under the bass staff, and a printed line keeps only a small margin around the notation.
  expect(pedalTop).toBeLessThan(BASS_BOTTOM_LINE + 40)
  expect(printed.top).toBeGreaterThan(TREBLE_TOP_LINE - 50)
  expect(printed.bottom).toBeLessThan(BASS_BOTTOM_LINE + 60)
})
