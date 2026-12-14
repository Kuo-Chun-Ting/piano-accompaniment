import { restoreJob } from './restoreJob'
import { expect, test, type Page } from '@playwright/test'
import { buildAudioScoreFixture, readPianoFlac } from '../fixtures/audioScore'

async function openScore(page: Page, measures = 12, lyric?: string) {
  const result = buildAudioScoreFixture()
  const [measure] = result.version.measures
  result.version.measures = Array.from({ length: measures }, (_, index) => ({
    ...measure!, index: index + 1, ...(lyric ? { lyrics: [{ startBeat: 1, text: lyric }] } : {}),
  }))
  await page.route('**/piano.flac', route => route.fulfill({ contentType: 'audio/flac', body: readPianoFlac() }))
  await page.route('**/api/audio-scores/reading', route => route.fulfill({ json: { id: 'reading', status: 'succeeded', title: result.title, result } }))
  await restoreJob(page, 'reading')
  await expect(page.locator('.score-system[data-layout-ready=true]').first()).toBeVisible()
}

/**
 * A trackpad swipe arrives as a burst of horizontal wheel steps; positive is toward the next page.
 * It travels 800 px, past half of the 1280 px stage, so it turns however slowly the steps arrive.
 */
async function trackpadSwipe(page: Page, direction: 1 | -1) {
  for (let step = 0; step < 8; step++) await page.mouse.wheel(direction * 100, 0)
  // Let the gesture end and the page slide over before the next swipe.
  await page.waitForTimeout(900)
}

/** One finger down at the first x, through the middle ones, and up at the last, pausing between each. */
async function touchDrag(page: Page, xs: number[], pause = 0) {
  const stage = page.locator('[data-workspace-scroll]')
  const touch = { pointerType: 'touch', pointerId: 7, isPrimary: true, bubbles: true, clientY: 400 }
  for (const [index, x] of xs.entries()) {
    const type = index === 0 ? 'pointerdown' : index === xs.length - 1 ? 'pointerup' : 'pointermove'
    if (index && pause) await page.waitForTimeout(pause)
    await stage.dispatchEvent(type, { ...touch, clientX: x })
  }
}

/** A key pressed while a Chinese input method is on reports its own character, not the Latin letter. */
async function pressWithInputMethod(page: Page, key: string, code: string) {
  await page.evaluate(([key, code]) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }))
  }, [key, code])
}

test('test_reading_mode_when_entered_then_shows_only_the_score_and_returns_without_playing', async ({ page }, testInfo) => {
  // Arrange
  await openScore(page)
  const exit = page.getByRole('button', { name: 'Exit reading mode' })

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 })

    // Act
    await page.getByRole('button', { name: 'Reading mode' }).click()

    // Assert: the score covers the window, with no site header, toolbar or Scores button.
    const reading = (await page.locator('.score-workspace.reading').boundingBox())!
    expect(reading).toEqual({ x: 0, y: 0, width, height: 844 })
    await expect(page.locator('[data-score-controls]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Scores' })).toHaveCount(0)
    await expect(exit).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`reading-${width}.png`) })

    // Act & Assert: tapping the score does not play; Esc and the Exit button both leave.
    await page.mouse.click(width / 2, 400)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeDisabled()
    await pressWithInputMethod(page, 'ㄑ', 'KeyF')
    await exit.click()
    await expect(page.getByRole('button', { name: 'Scores' })).toBeVisible()
  }
})

test('test_reading_mode_when_pages_turned_then_breaks_between_lines_and_returns_to_the_page_shown', async ({ page }, testInfo) => {
  // Arrange: ten score lines, more than fit on one screen.
  await page.setViewportSize({ width: 1280, height: 844 })
  await openScore(page, 40)
  const rows = page.locator('.system-row')
  const stage = page.locator('[data-workspace-scroll]')
  const pageNumber = page.locator('.reading-page')
  const box = async (index: number) => (await rows.nth(index).boundingBox())!
  const shownPage = async () => Number((await pageNumber.textContent())!.split(' / ')[0])
  const firstShownRow = () => page.evaluate(() =>
    [...document.querySelectorAll('.system-row')].findIndex(row => row.getBoundingClientRect().top >= 0))

  // Act: start with the third line at the top of the default view.
  await rows.nth(2).evaluate(row => row.scrollIntoView())
  await stage.evaluate(element => { element.scrollTop -= 40 })
  await page.keyboard.press('f')

  // Assert: the page holding the third line opens, starting with a whole line.
  await expect(pageNumber).toHaveText(/^\d+ \/ \d+$/)
  const pages = Number((await pageNumber.textContent())!.split(' / ')[1])
  const start = await shownPage()
  expect(start).toBeGreaterThan(1)
  expect(pages).toBeGreaterThanOrEqual(start + 2)
  const third = await box(2)
  expect(third.y).toBeGreaterThanOrEqual(0)
  expect(third.y + third.height).toBeLessThanOrEqual(844)
  expect((await box(await firstShownRow())).y).toBeLessThan(60)
  await page.screenshot({ path: testInfo.outputPath('reading-page.png') })

  // Act & Assert: keys turn the page; a second press while the page is still sliding also counts.
  await page.keyboard.press('ArrowRight')
  await expect(pageNumber).toHaveText(`${start + 1} / ${pages}`)
  expect((await box(2)).y).toBeLessThan(0)
  await page.keyboard.press('PageUp')
  await expect(pageNumber).toHaveText(`${start} / ${pages}`)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(pageNumber).toHaveText(`${start + 2} / ${pages}`)
  await pressWithInputMethod(page, 'Process', 'PageUp')
  await expect(pageNumber).toHaveText(`${start + 1} / ${pages}`)
  const firstOfPage = await firstShownRow()

  // Act & Assert: leaving shows that page's first line just below the toolbar.
  await page.keyboard.press('Escape')
  const controls = (await page.locator('[data-score-controls]').boundingBox())!
  const returned = (await box(firstOfPage)).y
  expect(returned).toBeGreaterThanOrEqual(controls.y + controls.height - 1)
  expect(returned).toBeLessThan(controls.y + controls.height + 60)

  // Act & Assert: on a phone the whole sheet fits the width, with no sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press('f')
  const sheet = (await page.locator('.score-sheet:not([data-reading-neighbor] *)').boundingBox())!
  expect(sheet.x).toBeGreaterThanOrEqual(0)
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: testInfo.outputPath('reading-phone.png') })
})

test('test_reading_mode_when_swiped_then_page_follows_and_turns_past_half_or_on_a_flick_and_wraps_at_the_ends', async ({ page }) => {
  // Arrange: start on the first page.
  await page.setViewportSize({ width: 1280, height: 844 })
  await openScore(page, 40)
  const pageNumber = page.locator('.reading-page')
  await page.keyboard.press('f')
  await expect(pageNumber).toHaveText(/^1 \/ \d+$/)
  const pages = Number((await pageNumber.textContent())!.split(' / ')[1])

  // Act & Assert: one two-finger trackpad swipe turns one page each way.
  await page.mouse.move(640, 400)
  await trackpadSwipe(page, 1)
  await expect(pageNumber).toHaveText(`2 / ${pages}`)
  await trackpadSwipe(page, -1)
  await expect(pageNumber).toHaveText(`1 / ${pages}`)

  // Act & Assert: turning back from the first page shows the last, and on from the last shows the first.
  await trackpadSwipe(page, -1)
  await expect(pageNumber).toHaveText(`${pages} / ${pages}`)
  await page.keyboard.press('ArrowRight')
  await expect(pageNumber).toHaveText(`1 / ${pages}`)

  // Act & Assert: a quick one-finger flick turns the page however short it is.
  await touchDrag(page, [300, 200, 100])
  await expect(pageNumber).toHaveText(`2 / ${pages}`)
  await touchDrag(page, [100, 200, 300])
  await expect(pageNumber).toHaveText(`1 / ${pages}`)

  // Act & Assert: while dragged, the next page follows in from the right; let go before half and it springs back.
  const stage = page.locator('[data-workspace-scroll]')
  const touch = { pointerType: 'touch', pointerId: 8, isPrimary: true, bubbles: true, clientY: 400 }
  await stage.dispatchEvent('pointerdown', { ...touch, clientX: 900 })
  await stage.dispatchEvent('pointermove', { ...touch, clientX: 700 })
  const next = (await page.locator('[data-reading-neighbor="1"]').boundingBox())!
  expect(next.x).toBeGreaterThan(1000)
  expect(next.x).toBeLessThan(1280)
  await page.waitForTimeout(200)
  await stage.dispatchEvent('pointerup', { ...touch, clientX: 700 })
  await page.waitForTimeout(500)
  await expect(pageNumber).toHaveText(`1 / ${pages}`)

  // Act & Assert: a slow drag past half the width turns the page.
  await touchDrag(page, [1100, 700, 300, 300], 200)
  await expect(pageNumber).toHaveText(`2 / ${pages}`)

  // Act & Assert: taps anywhere do not turn.
  for (const x of [100, 640, 1180]) await page.mouse.click(x, 400)
  await page.waitForTimeout(500)
  await expect(pageNumber).toHaveText(`2 / ${pages}`)
})

test('test_reading_mode_when_a_phone_lies_sideways_then_each_page_shows_its_lines_and_lyrics_whole', async ({ page }) => {
  // Arrange: a phone on its side, too short for the title and a line with lyrics at full size.
  await page.setViewportSize({ width: 844, height: 390 })
  await openScore(page, 40, '回家的路')
  const pageNumber = page.locator('.reading-page')
  /** The part of the sheet the page shows, and the lines and lyrics that fall in it, in window pixels. */
  const shownPage = () => page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>('.score-sheet:not([data-reading-neighbor] *)')!
    const box = sheet.getBoundingClientRect()
    const ratio = box.height / sheet.offsetHeight
    const [top, , bottom] = getComputedStyle(sheet).clipPath.match(/[\d.]+/g)!.map(Number)
    const shown = { top: box.top + top! * ratio, bottom: box.bottom - bottom! * ratio }
    const inside = (selector: string) => [...sheet.querySelectorAll(selector)]
      .map(element => element.getBoundingClientRect())
      .filter(item => item.bottom > shown.top + 1 && item.top < shown.bottom - 1)
      .map(item => ({ top: item.top, bottom: item.bottom }))
    return { shown, rows: inside('.system-row'), lyrics: inside('.vf-score-lyrics text') }
  })

  // Act
  await page.keyboard.press('f')
  await expect(pageNumber).toHaveText(/^1 \/ \d+$/)
  const pages = Number((await pageNumber.textContent())!.split(' / ')[1])

  // Assert: every page fits the window, and each line and lyric it shows is whole.
  for (let number = 1; number <= Math.min(pages, 3); number++) {
    await expect(pageNumber).toHaveText(`${number} / ${pages}`)
    const { shown, rows, lyrics } = await shownPage()
    expect(shown.top).toBeGreaterThanOrEqual(-0.5)
    expect(shown.bottom).toBeLessThanOrEqual(390.5)
    expect(rows.length).toBeGreaterThan(0)
    expect(lyrics.length).toBeGreaterThan(0)
    for (const item of [...rows, ...lyrics]) {
      expect(item.top).toBeGreaterThanOrEqual(shown.top - 1)
      expect(item.bottom).toBeLessThanOrEqual(shown.bottom + 1)
    }
    await page.keyboard.press('ArrowRight')
  }
})
