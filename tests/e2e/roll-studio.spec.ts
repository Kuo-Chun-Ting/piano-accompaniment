import { expect, test, type Page } from '../fixtures/site'

/** The first visit sets out the examples, which come from the site itself. */
async function openRoom(page: Page): Promise<void> {
  await page.goto('/studio')
  await expect(page.locator('[data-test=song]')).toHaveCount(3, { timeout: 20_000 })
}
async function openScore(page: Page): Promise<void> {
  await openRoom(page)
  await page.locator('[data-studio=read]').click()
  await expect(page.locator('.playhead')).toBeVisible()
}
async function readProgress(page: Page): Promise<number> {
  return Number(await page.locator('[data-score-controls]').getByLabel('Playback progress').inputValue())
}
/** The glyph's box is much taller than the head, whose centre lies on its baseline. Rests use the same element. */
async function clickFirstNote(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    const isHead = (code = 0) => code >= 0xe0a0 && code <= 0xe0ff
    const text = [...document.querySelectorAll<SVGTextElement>('.vf-notehead > text:first-child')]
      .find(item => isHead(item.textContent?.codePointAt(0)))!
    const { x, y } = new DOMPoint(Number(text.getAttribute('x')) + 6, Number(text.getAttribute('y'))).matrixTransform(text.getScreenCTM()!)
    return { x, y }
  })
  await page.mouse.click(at.x, at.y)
}

test('test_studio_when_song_plays_across_views_then_keeps_position_until_reload_then_resets', async ({ page }) => {
  // Arrange
  await openScore(page)
  const controls = page.locator('[data-score-controls]')

  // Act & Assert: the staves, the line and the keys follow the same music.
  await controls.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => readProgress(page), { timeout: 15_000 }).toBeGreaterThan(0.02)
  await expect(page.locator('.roll-keyboard [data-state=down]').first()).toBeVisible()
  await expect(page.locator('.vf-notehead > [data-hand]').first()).toBeAttached()

  const onScore = await readProgress(page)
  await page.locator('[data-test=to-roll]').click()
  await expect(controls.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect.poll(() => readProgress(page)).toBeGreaterThan(onScore)

  await page.locator('[data-test=to-room]').click()
  const inRoom = page.locator('[data-studio=play]')
  await expect(inRoom).toHaveAttribute('aria-label', 'Pause')
  await inRoom.click()
  await expect(inRoom).toHaveAttribute('aria-label', 'Play')
  const left = Number(await page.locator('.room-player').getByLabel('Playback progress').inputValue())
  expect(left).toBeGreaterThan(onScore)

  await page.reload()
  await page.locator('[data-studio=read]').click()
  await expect.poll(() => readProgress(page)).toBe(0)
  await expect(page.locator('.roll-keyboard [data-state=down]')).toHaveCount(0)
  await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('test_studio_when_note_is_clicked_then_shows_its_key_and_keeps_the_place', async ({ page }) => {
  // Arrange
  await openScore(page)
  const before = await readProgress(page)

  // Act
  await clickFirstNote(page)

  // Assert
  await expect(page.locator('.roll-keyboard [data-state=held]')).toHaveCount(1)
  expect(await readProgress(page)).toBe(before)
})

test('test_studio_when_phone_is_on_its_side_then_shows_both_staves_between_controls_and_keys', async ({ page }) => {
  // Arrange
  await page.setViewportSize({ width: 844, height: 390 })

  // Act
  await openScore(page)

  // Assert: each bar draws its treble staff and then its bass staff.
  const row = page.locator('.system-row').first()
  await expect(row.locator('[data-layout-ready=true]')).toBeVisible()
  const controls = (await page.locator('[data-score-controls]').boundingBox())!
  const keys = (await page.locator('.roll-keyboard .keys').boundingBox())!
  const treble = (await row.locator('.vf-stave').nth(0).boundingBox())!
  const bass = (await row.locator('.vf-stave').nth(1).boundingBox())!
  expect(treble.y).toBeGreaterThan(controls.y + controls.height)
  expect(bass.y + bass.height).toBeLessThan(keys.y)
  const stage = await page.locator('.score-stage').evaluate(({ scrollWidth, clientWidth }) => ({ scrollWidth, clientWidth }))
  expect(stage.scrollWidth).toBe(stage.clientWidth)

  // The smaller drawing must still answer where it is touched.
  await clickFirstNote(page)
  await expect(page.locator('.roll-keyboard [data-state=held]')).toHaveCount(1)
})

test('test_studio_when_opened_on_a_phone_then_keys_are_wide_enough_and_nothing_overflows', async ({ page }) => {
  // Arrange
  await page.setViewportSize({ width: 390, height: 844 })

  // Act
  await openScore(page)
  await page.locator('[data-test=mark]').click()

  // Assert
  const key = await page.locator('.roll-keyboard .middle').boundingBox()
  expect(key!.width).toBeGreaterThan(9)
  await expect(page.locator('[data-test=ribbon]')).toHaveText('1')
  for (const view of ['to-score', 'to-roll', 'to-shelf']) {
    await page.locator(`[data-test=${view}]`).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
  await expect(page.locator('[data-test=song]')).toHaveCount(3)
})

test('test_studio_when_seeking_in_reading_mode_then_the_playing_line_stays_on_the_visible_page', async ({ page }) => {
  // Arrange
  await page.setViewportSize({ width: 1440, height: 900 })
  await openRoom(page)
  await page.locator('.room-source').click()
  await page.locator('[data-studio=read]').click()
  await page.getByRole('button', { name: 'Reading mode' }).click()
  const player = page.locator('.reading .instrument .playback-controls')
  await player.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(player.getByRole('button', { name: 'Pause' })).toBeVisible()
  const track = player.getByRole('slider')
  const box = (await track.boundingBox())!
  const row = page.locator('.score-stage > .score-sheet .system-row:has(.playhead)')

  // Act & Assert
  for (const fraction of [0.65, 0.25]) {
    await track.click({ position: { x: box.width * fraction, y: box.height / 2 } })
    await expect.poll(async () => Math.abs(Number(await track.inputValue()) - fraction)).toBeLessThan(0.05)
    // A clipped line can have the right coordinates and still be invisible.
    await expect.poll(() => row.evaluate(line => {
      const { top, height, left, width } = line.getBoundingClientRect()
      return document.elementsFromPoint(left + width / 2, top + height / 2).includes(line)
    })).toBe(true)
  }
})

test('test_studio_when_original_runs_out_then_keeps_the_chosen_place_across_views_until_score_resumes', async ({ page }) => {
  // Arrange
  await openRoom(page)
  const source = page.locator('.room-source')
  await source.click()
  await page.locator('[data-studio=read]').click()
  const controls = page.locator('[data-score-controls]')
  await controls.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => readProgress(page)).toBeGreaterThan(.01)

  // Act: this example's recording finishes before the last bars of the score.
  const track = controls.getByLabel('Playback progress')
  const box = (await track.boundingBox())!
  await track.click({ position: { x: box.width * .82, y: box.height / 2 } })

  // Assert
  await expect(controls.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  const target = await readProgress(page)
  expect(target).toBeGreaterThan(.78)
  await page.locator('[data-test=to-roll]').click()
  await expect(page.locator('.paper')).toBeVisible()
  expect(await readProgress(page)).toBe(target)
  await page.locator('[data-test=to-room]').click()
  const bar = page.locator('.room-player').getByLabel('Playback progress')
  expect(Number(await bar.inputValue())).toBe(target)
  await source.click()
  await page.locator('[data-studio=play]').click()
  await expect.poll(async () => Number(await bar.inputValue()), { timeout: 15_000 }).toBeGreaterThan(target)
  await page.locator('[data-studio=stop]').click()
  await expect(bar).toHaveValue('0')
})

test('test_studio_when_seeking_or_turning_a_phone_in_the_editor_then_keeps_the_line_in_view', async ({ page }) => {
  // Arrange
  const portrait = { width: 390, height: 844 }
  await page.setViewportSize(portrait)
  await openRoom(page)
  await page.locator('[data-studio=edit]').click()
  const slider = page.locator('[data-score-controls] .overall-progress')
  const line = page.locator('.score-stage > .score-sheet .playhead')
  const box = (await slider.boundingBox())!

  // Act & Assert
  for (const part of [.2, .47, .72, .489, .9]) {
    await slider.click({ position: { x: box.width * part, y: box.height / 2 } })
    await expect.poll(async () => Math.abs(await readProgress(page) - part)).toBeLessThan(.05)
    await expect(line).toBeInViewport()
  }
  const held = await readProgress(page)
  for (const size of [{ width: 844, height: 390 }, portrait]) {
    await page.setViewportSize(size)
    await expect(line).toBeInViewport()
    expect(await readProgress(page)).toBe(held)
  }
})

test('test_studio_when_paused_viewing_other_bars_then_toggling_the_keys_preserves_the_reading_position', async ({ page }) => {
  // Arrange
  await page.setViewportSize({ width: 1440, height: 900 })
  await openScore(page)
  const stage = page.locator('.score-stage')
  const slider = page.locator('[data-score-controls] .overall-progress')
  const box = (await slider.boundingBox())!
  await slider.click({ position: { x: box.width * .8, y: box.height / 2 } })
  const scrollTop = () => stage.evaluate(element => element.scrollTop)
  const height = () => stage.evaluate(element => element.clientHeight)
  await expect.poll(scrollTop).toBeGreaterThan(180)
  const held = await readProgress(page)
  const expanded = await height()
  await stage.evaluate(element => { element.scrollTop = 0 })

  // Act & Assert
  const toggle = page.locator('[data-test=keys]')
  await toggle.click()
  await expect.poll(height).toBeGreaterThan(expanded)
  await expect.poll(scrollTop).toBe(0)
  await toggle.click()
  await expect.poll(height).toBe(expanded)
  await expect.poll(scrollTop).toBe(0)
  expect(await readProgress(page)).toBe(held)
})
