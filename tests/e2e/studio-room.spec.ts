import { buildAudioWavFixture } from '../fixtures/audioScore'
import { expect, test } from '../fixtures/site'

test('test_studio_when_webgl_is_missing_then_selects_a_book_and_preserves_playback_controls', async ({ page }) => {
  // Arrange
  const sample = buildAudioWavFixture(1)
  await page.route('https://cdn.jsdelivr.net/**/*.mp3', route => route.fulfill({ contentType: 'audio/wav', body: sample }))
  await page.addInitScript(() => {
    const create = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, kind: string, ...args: unknown[]){
      return kind.startsWith('webgl') ? null : Reflect.apply(create, this, [kind,...args])
    } as typeof create
  })
  await page.goto('/studio/')
  const room = page.locator('.piano-room.failed')
  const current = room.locator('.room-title')
  await expect(current).toBeVisible()
  const first = await current.innerText()
  const other = room.locator('.room-placeholder button').nth(1)
  await expect(other).toBeVisible()
  const title = await other.innerText()
  // Act
  await other.click()
  await expect(current).toHaveText(title)
  await room.locator('[data-studio=play]').click()
  await expect.poll(() => room.locator('.room-song input').inputValue()).not.toBe('0')
  await room.locator('[data-studio=play]').click()
  await page.reload()
  // Assert
  expect(first).not.toBe(title)
  await expect(current).toHaveText(title)
  await expect(room.locator('[data-studio=play]')).toHaveAccessibleName('Play')
  await expect(room.locator('[data-studio=add]')).toBeEnabled()
  await expect(room.locator('[data-studio=shelf]')).toBeEnabled()
})

test('test_studio_when_transcription_finishes_in_the_background_then_keeps_the_current_piece_until_opened', async ({ page, api }) => {
  test.setTimeout(90_000)
  // Arrange
  api.inference('bs-roformer-infer', 'hold')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/studio/')
  const current = page.locator('.piano-room .room-title')
  await expect(current).toBeVisible({ timeout: 15_000 })
  const original = await current.innerText()
  await page.locator('[data-studio=add]').click()
  await page.locator('.roll-intake input[type=file]').setInputFiles({
    name: 'Nocturne.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(2),
  })
  // Act
  await page.locator('[data-test=start]').click()
  await expect(page.locator('.roll-intake [role=status]')).toContainText('Separating piano', { timeout: 20_000 })
  await page.locator('[data-test=intake-close]').click()
  api.inference('bs-roformer-infer', 'release')
  // Assert
  const show = page.locator('[data-test=show-finished]')
  await expect(show).toBeVisible({ timeout: 45_000 })
  await expect(current).toHaveText(original)
  await show.click()
  await expect(page.locator('.desk .bar h1')).toHaveText('Nocturne')
  await page.locator('[data-test=to-room]').click()
  await expect(current).toHaveText('Nocturne')
  expect(api.jobs).toHaveLength(1)
})

test('test_studio_when_phone_is_horizontal_then_both_staves_fit_above_the_keys', async ({ newPage }) => {
  // Arrange
  const page = await newPage({ locale: 'zh-TW', viewport: { width: 740, height: 360 }, hasTouch: true, reducedMotion: 'reduce'})
  await page.goto('/studio/')
  const controls = page.locator('[data-score-controls]')
  const keys = page.locator('.roll-keyboard')
  // Act
  await page.locator('[data-studio=read]').tap()
  const firstSystem = page.locator('.score-sheet .system-row').first()
  await expect(firstSystem.locator('.vf-stave').nth(1)).toBeVisible()
  // Assert
  for (const viewport of [{ width: 740, height: 360 }, { width: 667, height: 350 }]) {
    await page.setViewportSize(viewport)
    const progress = controls.locator('.overall-progress')
    await expect.poll(async () => (await progress.boundingBox())?.width).toBeGreaterThanOrEqual(50)
    await expect.poll(async () => {
      const staves = await firstSystem.locator('.vf-stave').evaluateAll(elements =>
        elements.slice(0, 2).map(element => element.getBoundingClientRect()))
      const upper = await controls.boundingBox()
      const lower = await keys.boundingBox()
      return !!upper && !!lower && staves.length === 2 &&
        staves.every(staff => staff.top >= upper.y + upper.height && staff.bottom <= lower.y)
    }).toBe(true)
  }
  await page.close()
})

test('test_studio_when_a_wav_is_reselected_then_cancels_and_reconnects_the_next_job_without_an_extra_upload', async ({ newPage, api }) => {
  test.setTimeout(100_000)
  // Arrange
  api.inference('bs-roformer-infer', 'hold')
  const page = await newPage({ locale: 'en', viewport: { width: 375, height: 549 }, hasTouch: true, reducedMotion: 'reduce' })
  await page.goto('/studio/?intake=B')
  const intake = page.locator('.roll-intake')
  const input = intake.locator('input[type=file]')
  const start = intake.locator('[data-test=start]')
  const phase = intake.locator('[role=status]')
  const sample = { name: 'Practice.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(3) }
  await page.locator('[data-studio=add]').tap()
  await input.setInputFiles(sample)
  await intake.locator('button.play').tap()
  await expect(intake.locator('audio')).toHaveJSProperty('paused', false)
  // Act
  await input.setInputFiles({ ...sample, name: 'Reprise.wav' })
  await expect(intake.locator('audio')).toHaveJSProperty('paused', true)
  await start.tap()
  await expect(phase).toContainText('Separating piano', { timeout: 25_000 })
  await intake.getByRole('button', { name: 'Cancel', exact: true }).tap()
  await expect(start).toBeEnabled({ timeout: 15_000 })
  await start.tap()
  await expect(phase).toContainText('Separating piano', { timeout: 25_000 })
  await page.reload()
  await expect(phase).toContainText('Separating piano', { timeout: 15_000 })
  api.inference('bs-roformer-infer', 'release')
  // Assert
  await expect(page.locator('.desk .bar h1')).toHaveText('Reprise', { timeout: 45_000 })
  expect(api.jobs).toHaveLength(2)
  await page.close()
})

test('test_studio_when_the_phone_rotates_then_the_last_key_signature_is_tappable_above_the_piano', async ({ newPage }) => {
  // Arrange
  const page = await newPage({ locale: 'en', viewport: { width: 375, height: 549 }, hasTouch: true, reducedMotion: 'reduce' })
  await page.goto('/studio/')
  await page.locator('[data-studio=edit]').tap()
  const key = page.getByRole('button', { name: 'Score key', exact: true })
  const panel = page.locator('.key-panel')
  const last = panel.locator('.options button').last()
  // Act
  await key.tap()
  for (const viewport of [{ width: 375, height: 549 }, { width: 667, height: 260 }]) {
    await page.setViewportSize(viewport)
    await expect(panel).toBeVisible()
    // Assert
    await expect.poll(() => last.evaluate(button => {
      button.closest('.key-panel')!.scrollTop = 1000
      const box = button.getBoundingClientRect()
      return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest('button') === button
    })).toBe(true)
  }
  const chosen = await last.getAttribute('aria-label')
  await last.tap()
  await expect(key).toContainText(chosen!)
  await page.close()
})

test('test_studio_when_visiting_a_saved_link_then_opens_that_piece_and_keeps_the_intake_choice', async ({ newPage }) => {
  // Arrange
  const page = await newPage({ hasTouch: true, viewport: { width: 375, height: 549 }, reducedMotion: 'reduce' })
  await page.goto('/studio/')
  await expect(page.locator('[data-test=song]')).toHaveCount(3, { timeout: 20_000 })

  // Act
  await page.goto('/studio/?intake=B&score=example-greensleeves')

  // Assert
  await expect(page.locator('.desk .bar h1')).toHaveText('Greensleeves')
  await page.locator('[data-test=to-room]').tap()
  await expect(page).toHaveURL(/\/studio\/\?intake=B$/)
  await expect(page.locator('.room-title')).toHaveText('Greensleeves')
  await page.locator('[data-studio=add]').tap()
  await expect(page.locator('.roll-intake .card [data-test=link]')).toBeVisible()
})
