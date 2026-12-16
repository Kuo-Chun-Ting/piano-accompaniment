import { expect, test } from '@playwright/test'
import { buildAudioScoreFixture, buildAudioWavFixture, readPianoFlac } from '../fixtures/audioScore'

test('test_audio_studio_when_file_selected_then_previews_locally_and_clears_without_upload', async ({ page }) => {
  // Arrange
  const uploads: string[] = []
  page.on('request', request => { if (request.method() === 'POST') uploads.push(request.url()) })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const create = page.getByRole('button', { name: 'Transcribe', exact: true })
  const target = page.locator('.file-picker')
  await expect(create).toBeDisabled()
  await expect(target).toContainText('Max 60 seconds · 25 MB')
  // Act: choose a real WAV, without submitting it to the server.
  const chooserPromise = page.waitForEvent('filechooser')
  await target.click()
  await (await chooserPromise).setFiles({ name: 'first.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(8) })
  // Assert
  await expect(page.locator('.file-info')).toContainText('first.wav')
  await expect(create).toBeEnabled()
  expect((await create.boundingBox())!.y).toBeGreaterThan((await page.locator('.drop-zone').boundingBox())!.y)
  const preview = page.getByRole('region', { name: 'Audio preview' })
  const media = preview.locator('audio')
  await expect(preview.getByRole('button', { name: 'Play', exact: true })).toBeEnabled()
  expect(await media.evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true)
  expect(await media.evaluate((audio: HTMLAudioElement) => audio.currentSrc)).toMatch(/^blob:/)
  await expect(preview.getByRole('button', { name: 'Stop' })).toHaveCount(0)
  // Act: play, pause, seek both directions, and resume from the new time.
  await preview.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => media.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0)
  await preview.getByRole('button', { name: 'Pause', exact: true }).click()
  expect(await media.evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true)
  const progress = preview.getByLabel('Playback progress')
  await progress.fill('0.75')
  await progress.dispatchEvent('change')
  await expect.poll(() => media.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeCloseTo(6, 1)
  await progress.fill('0.25')
  await progress.dispatchEvent('change')
  await expect.poll(() => media.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeCloseTo(2, 1)
  await preview.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => media.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(2)
  // Dropping a new file replaces the selection without opening a picker.
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    const audio = document.querySelector('audio')!
    Reflect.set(window, '__oldPreviewAudio', audio)
    data.items.add(new File(['RIFF0000WAVEtest'], 'a-very-long-recording-name-that-must-not-push-the-controls-outside-the-screen.wav', { type: 'audio/wav' }))
    return data
  })
  await page.locator('.drop-zone').dispatchEvent('dragover', { dataTransfer: transfer })
  await expect(page.locator('.drop-zone')).toHaveClass(/dragging/)
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.locator('.filename')).toContainText('a-very-long-recording')
  expect(await page.evaluate(() => (Reflect.get(window, '__oldPreviewAudio') as HTMLAudioElement).paused)).toBe(true)
  await expect(page.locator('.drop-zone')).not.toHaveClass(/dragging/)
  await transfer.dispose()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('heading', { name: 'Piano Accompaniment Studio', exact: true })).toBeVisible()
  const row = await page.locator('.drop-zone').boundingBox()
  expect(row!.x + row!.width).toBeLessThanOrEqual(390)
  const nameBounds = await page.locator('.filename').boundingBox()
  const removeBounds = await page.getByRole('button', { name: 'Remove file', exact: true }).boundingBox()
  expect(nameBounds!.x + nameBounds!.width).toBeLessThanOrEqual(removeBounds!.x)
  await expect(page.locator('.filename')).toHaveAttribute('title', 'a-very-long-recording-name-that-must-not-push-the-controls-outside-the-screen.wav')
  await expect(page.locator('.filename-tail')).toHaveText('reen.wav')
  expect(await page.locator('.filename-start').evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
  const previewBox = await preview.boundingBox()
  const fileBox = await page.locator('.file-info').boundingBox()
  expect(previewBox!.x + previewBox!.width).toBeLessThanOrEqual(390)
  expect(previewBox!.y - (fileBox!.y + fileBox!.height)).toBeGreaterThanOrEqual(12)
  // Remove must not open the picker underneath it.
  let pickersOpened = 0
  page.on('filechooser', () => { pickersOpened++ })
  await page.getByRole('button', { name: 'Remove file', exact: true }).click()
  await expect(target).toContainText('Choose a WAV file')
  await expect(create).toBeDisabled()
  await expect(preview).toHaveCount(0)
  expect(pickersOpened).toBe(0)
  expect(uploads).toEqual([])
  // The empty note remains keyboard accessible after clearing.
  const keyboardChooser = page.waitForEvent('filechooser')
  await page.getByLabel('Audio file', { exact: true }).focus()
  await page.keyboard.press('Enter')
  await (await keyboardChooser).setFiles({ name: 'second.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(1) })
  await expect(create).toBeEnabled()
})

test('test_audio_studio_when_waiting_on_mobile_then_shows_full_startup_hint_and_controls', async ({ page }, testInfo) => {
  // Hold the readiness request until the user cancels.
  await page.route('**/api/ready', () => {})
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: '楓.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(8),
  })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()

  const hint = page.locator('.wait-hint')
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await expect(hint).toContainText('2–3 minutes')
  await expect(hint).toContainText('Azure’s free tier')
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 640 })
    for (const item of [page.getByRole('status'), page.getByRole('timer'), cancel, hint]) {
      await expect(item).toBeInViewport({ ratio: 1 })
      expect(await item.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
    }
    await page.screenshot({ path: testInfo.outputPath(`startup-${width}.png`) })
  }
  await cancel.click()
  await expect(hint).toBeHidden()
})

test('test_audio_studio_when_phases_advance_then_updates_segments_without_moving_preview', async ({ page }, testInfo) => {
  // Arrange
  let stage = 'separate-piano'
  await page.route('**/api/audio-scores', route => route.fulfill({ status: 202, json: { id: 'phases', title: 'song', status: 'running', stage } }))
  await page.route('**/api/audio-scores/phases', route => route.fulfill({ json: { id: 'phases', title: 'song', status: 'running', stage } }))
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(8) })
  const preview = page.getByRole('region', { name: 'Audio preview' })
  const before = await preview.boundingBox()
  const panel = page.locator('.import-panel')
  await expect(panel).toBeVisible()
  const panelBefore = await panel.boundingBox()
  // Act & Assert
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  for (const [nextStage, label, completed] of [
    ['separate-piano', 'Separating piano', 1],
    ['transcribe-midi', 'Recognizing notes', 2],
    ['transcribe-lyrics', 'Recognizing lyrics', 3],
    ['build-score', 'Creating score', 4],
  ] as const) {
    stage = nextStage
    await expect(page.getByRole('status')).toContainText(label)
    await expect(page.locator('.phase-progress .complete')).toHaveCount(completed)
    await expect(page.locator('.phase-progress [aria-current=step]')).toHaveCount(1)
    expect((await preview.boundingBox())?.y).toBe(before?.y)
    expect(await panel.boundingBox()).toEqual(panelBefore)
    await expect(panel.getByRole('status')).toContainText(label)
    await expect(panel.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible()
  }
  await page.screenshot({ path: testInfo.outputPath('progress-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: testInfo.outputPath('progress-mobile.png') })
})

test('test_audio_studio_when_uploaded_then_renders_restores_and_seeks_native_reference_audio', async ({ page }) => {
  // Arrange: only the transcription backend is stubbed, not browser audio or score rendering.
  const wav = buildAudioWavFixture()
  const flac = readPianoFlac()
  const result = buildAudioScoreFixture()
  result.referenceAudio!.src = '/fixture-piano.flac'
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    const NativeAudio = window.Audio
    window.Audio = class extends NativeAudio {
      constructor(src?: string) { super(src); Reflect.set(window, '__testAudio', this) }
    }
  })
  let polls = 0
  let deleted = false
  await page.route('**/api/audio-scores', async route => {
    expect(route.request().headers()['x-audio-filename']).toBe(encodeURIComponent('楓.wav'))
    expect(route.request().postDataBuffer()?.subarray(0, 4).toString()).toBe('RIFF')
    await route.fulfill({ status: 202, json: { id: 'fixture', title: '楓', status: 'running', stage: 'starting' } })
  })
  await page.route('**/api/audio-scores/fixture', route => {
    if (route.request().method() === 'DELETE') deleted = true
    if (deleted) return route.fulfill({ status: 404, json: { message: 'Score not found.' } })
    return route.fulfill({ json: ++polls < 2
      ? { id: 'fixture', title: '楓', status: 'running', stage: 'separate-piano' }
      : { id: 'fixture', title: '楓', status: 'succeeded', stage: 'build-score', result } })
  })
  await page.route('**/fixture-piano.flac', route => {
    if (deleted) return route.fulfill({ status: 404 })
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '')
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Number(range[2]) : flac.length - 1
    return route.fulfill({
      status: range ? 206 : 200, contentType: 'audio/flac', body: flac.subarray(start, end + 1),
      headers: { 'Accept-Ranges': 'bytes', ...(range ? { 'Content-Range': `bytes ${start}-${end}/${flac.length}` } : {}) },
    })
  })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  // Act
  await expect(page.getByRole('group', { name: 'Input source' })).toHaveCount(0)
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({ name: '楓.wav', mimeType: 'audio/wav', buffer: wav })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  // Assert
  await expect(page.getByRole('status')).toContainText('Separating piano')
  await expect(page.locator('.score-system svg').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rich', exact: true })).toHaveCount(0)
  // Act: once the browser has saved the score, it asks the server to delete the job; reopen it and seek to the tenth measure.
  await expect.poll(() => deleted).toBe(true)
  await page.reload()
  await expect(page.locator('.score-system svg').first()).toBeVisible()
  await page.getByLabel('Playback source', { exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Original Piano', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  const progress = page.getByLabel('Playback progress')
  await progress.fill('0.75')
  await progress.dispatchEvent('change')
  await expect.poll(() => page.evaluate(() => (Reflect.get(window, '__testAudio') as HTMLAudioElement).currentTime)).toBeGreaterThanOrEqual(20)
  await progress.fill('0.1')
  await progress.dispatchEvent('change')
  await expect.poll(() => page.evaluate(() => (Reflect.get(window, '__testAudio') as HTMLAudioElement).currentTime)).toBeLessThan(6)
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  // Assert: transport stays together and tempo does not cover the time on a narrow screen.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible()
  const playerBox = await page.locator('.score-playback').boundingBox()
  const tempoBox = await page.locator('.tempo-control').boundingBox()
  expect(playerBox!.x + playerBox!.width).toBeLessThanOrEqual(390)
  expect(tempoBox!.y).toBeGreaterThanOrEqual(playerBox!.y + playerBox!.height)
  await page.setViewportSize({ width: 1280, height: 720 })
  expect(errors).toEqual([])
  await page.getByRole('button', { name: 'Scores' }).click()
  await expect(page.locator('[data-test=score-tile]')).toHaveText(/Audio Fixture/)
  await expect(page.getByRole('button', { name: 'Chord Sheet Image' })).toHaveCount(0)
})

test('test_audio_studio_when_transcription_fails_then_can_retry_and_cancel', async ({ page }, testInfo) => {
  // Arrange
  let submissions = 0
  let cancelled = false
  await page.route('**/api/audio-scores', route => {
    submissions++
    return route.fulfill({ status: 202, json: { id: 'retry', title: 'song', status: 'running', stage: 'starting' } })
  })
  await page.route('**/api/audio-scores/retry', route => {
    if (route.request().method() === 'DELETE') cancelled = true
    return route.fulfill({ json: {
      id: 'retry', title: 'song', stage: 'transcribe-midi',
      status: cancelled ? 'cancelled' : submissions === 1 ? 'failed' : 'running',
      error: submissions === 1 ? 'Transcription failed. Please retry.' : undefined,
    } })
  })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(1) })
  // Act & Assert
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Transcription failed')
  await expect(page.locator('.import-panel').getByRole('alert')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('failed-desktop.png') })
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Recognizing notes')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toBeEnabled()
  // Reload retains the job, not the browser's local File. Provide a working next action.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Choose file again', exact: true })).toBeEnabled()
  await expect(page.getByText('Select the WAV file again to continue.')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('restored-mobile.png') })
  const chooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose file again', exact: true }).click()
  await (await chooserPromise).setFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(1) })
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toBeEnabled()
  await expect(page.getByRole('region', { name: 'Audio preview' })).toBeVisible()
  expect(submissions).toBe(2)
})

test('test_audio_studio_when_dragging_during_transcription_then_keeps_preview_interactive', async ({ page }) => {
  // Arrange: real browser audio and pointer events, only the model job is stubbed.
  await page.route('**/api/audio-scores', route => route.fulfill({ status: 202, json: { id: 'playing', title: 'song', status: 'running', stage: 'starting' } }))
  await page.route('**/api/audio-scores/playing', route => route.fulfill({ json: { id: 'playing', title: 'song', status: 'running', stage: 'transcribe-midi' } }))
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({ name: 'song.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(30) })
  const preview = page.getByRole('region', { name: 'Audio preview' })
  const media = preview.locator('audio')
  const slider = preview.getByLabel('Playback progress')
  await preview.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => media.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0)
  // Act: starting a job must not interrupt playback.
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Recognizing notes')
  await expect(preview.getByRole('button', { name: 'Pause', exact: true })).toBeEnabled()
  for (const fraction of [0.8, 0.2]) {
    const box = (await slider.boundingBox())!
    const current = Number(await slider.inputValue())
    await page.mouse.move(box.x + 8 + current * (box.width - 16), box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 8 + fraction * (box.width - 16), box.y + box.height / 2, { steps: 15 })
    // Hold longer than multiple media timeupdate events: the previous bug overwrote the thumb here.
    await page.waitForTimeout(1200)
    expect(Number(await slider.inputValue())).toBeCloseTo(fraction, 1)
    await page.mouse.up()
    await expect.poll(() => media.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(fraction * 30 - 1)
    expect(await media.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeLessThan(fraction * 30 + 2)
  }
  // Assert: pause is still available while the job runs.
  await preview.getByRole('button', { name: 'Pause', exact: true }).click()
  expect(await media.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true)
})

test('test_audio_studio_when_viewport_changes_then_keeps_import_and_result_controls_readable', async ({ page }, testInfo) => {
  // Arrange: use real UI and notation; only the transcription response is stubbed.
  const result = buildAudioScoreFixture()
  await page.route('**/api/audio-scores', route => route.fulfill({ status: 202, json: {
    id: 'layout', title: '楓', status: 'running', stage: 'build-score',
  } }))
  await page.route('**/api/audio-scores/layout', route => route.fulfill({ json: {
    id: 'layout', title: '楓', status: 'succeeded', stage: 'build-score', result,
  } }))
  await page.route('**/piano.flac', route => route.fulfill({ contentType: 'audio/flac', body: readPianoFlac() }))
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toBeDisabled()
  await page.screenshot({ path: testInfo.outputPath('home-empty.png') })

  // Act & Assert: the primary action is centered, and times sit beneath the preview track.
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: '楓.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(8),
  })
  const zone = (await page.locator('.drop-zone').boundingBox())!
  const action = (await page.getByRole('button', { name: 'Transcribe', exact: true }).boundingBox())!
  expect(zone.width).toBeLessThanOrEqual(400)
  expect(Math.abs(action.x + action.width / 2 - zone.x - zone.width / 2)).toBeLessThan(2)
  const preview = page.getByRole('region', { name: 'Audio preview' })
  const track = (await preview.getByLabel('Playback progress').boundingBox())!
  const elapsed = (await preview.locator('time[aria-label="Elapsed time"]').boundingBox())!
  const duration = (await preview.locator('time[aria-label="Duration"]').boundingBox())!
  expect(elapsed.y).toBeGreaterThanOrEqual(track.y + track.height)
  expect(duration.x).toBeGreaterThan(elapsed.x + elapsed.width)
  await page.screenshot({ path: testInfo.outputPath('home-selected.png') })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.locator('.score-system[data-layout-ready=true]')).toHaveCount(3)

  // Export sits across from the back button.
  const back = (await page.getByRole('button', { name: 'Scores' }).boundingBox())!
  const exportButton = (await page.getByRole('button', { name: 'Export' }).boundingBox())!
  expect(Math.abs(exportButton.y - back.y)).toBeLessThan(3)
  expect(exportButton.x).toBeGreaterThan(back.x + back.width)
  const play = (await page.getByRole('button', { name: 'Play', exact: true }).boundingBox())!
  const source = (await page.getByLabel('Playback source', { exact: true }).boundingBox())!
  expect(Math.abs(play.y + play.height / 2 - source.y - source.height / 2)).toBeLessThan(2)
  const sheet = (await page.locator('.score-sheet').boundingBox())!
  const controls = (await page.locator('.score-controls').boundingBox())!
  expect(sheet.y).toBeGreaterThanOrEqual(controls.y + controls.height)
  const stageBox = (await page.locator('[data-workspace-scroll]').boundingBox())!
  expect(controls.y).toBeGreaterThanOrEqual(stageBox.y)
  await page.screenshot({ path: testInfo.outputPath('score-desktop.png') })

  // The document scrolls, but playback and navigation remain available.
  await page.locator('[data-workspace-scroll]').evaluate(element => element.scrollTo(0, 400))
  expect(await page.locator('.score-controls').boundingBox()).toEqual(controls)
  expect((await page.locator('.score-sheet').boundingBox())!.y).toBeLessThan(controls.y + controls.height)
  await page.screenshot({ path: testInfo.outputPath('score-scrolled.png') })
  await page.getByLabel('Playback source', { exact: true }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Original Piano', exact: true })).toBeVisible()
  await page.getByLabel('Playback source', { exact: true }).click()

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    for (const label of ['Play', 'Stop', 'Scores', 'Export']) {
      const box = (await page.getByRole('button', { name: label, exact: true }).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
    await expect(page.getByLabel('Playback BPM')).toBeVisible()
    const toolbarBefore = await page.locator('.score-controls').boundingBox()
    await page.locator('[data-workspace-scroll]').evaluate(element => { element.scrollLeft = 200 })
    expect(await page.locator('.score-controls').boundingBox()).toEqual(toolbarBefore)
    await page.screenshot({ path: testInfo.outputPath(`score-${width}.png`) })
  }
  await page.getByRole('button', { name: 'Scores' }).click()
  await expect(page.locator('[data-test=score-tile]')).toHaveCount(1)
  await page.screenshot({ path: testInfo.outputPath('home-mobile.png') })
  await page.getByRole('button', { name: 'New Score', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'New score' })
  await expect(dialog.getByRole('button', { name: 'Try an example' })).toHaveAttribute('aria-expanded', 'false')
  const chooser = page.waitForEvent('filechooser')
  await dialog.locator('.file-picker').click()
  await (await chooser).setFiles({ name: '新歌.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(1) })
  await expect(page.getByRole('button', { name: 'Transcribe', exact: true })).toBeEnabled()
  await page.screenshot({ path: testInfo.outputPath('new-score-mobile.png') })
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('[data-test=score-tile]')).toHaveCount(1)
})

test('test_audio_studio_when_file_selected_then_brand_icon_matches_toolbar_and_only_transcribe_is_accented', async ({ page }) => {
  // Arrange
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('.file-picker').click()
  await (await chooserPromise).setFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(4) })
  const preview = page.getByRole('region', { name: 'Audio preview' })
  await expect(preview.getByRole('button', { name: 'Play', exact: true })).toBeEnabled()

  // Act
  const colors = await page.evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!)
    return {
      toolbarIcon: style('.studio-toolbar .app-icon').color,
      uploadIcon: style('.note-icon').color,
      play: style('.audio-preview .play').backgroundColor,
      remove: style('.remove-file').backgroundColor,
      transcribe: style('.primary').backgroundColor,
    }
  })

  // Assert
  expect(colors.uploadIcon).toBe(colors.toolbarIcon)
  expect(colors.play).toBe(colors.remove)
  expect(colors.play).not.toBe(colors.transcribe)
  const transcribe = page.getByRole('button', { name: 'Transcribe', exact: true })
  await transcribe.hover()
  await expect(transcribe).toHaveCSS('background-color', 'rgb(0, 102, 204)')
})

test('test_audio_studio_when_long_wav_or_busy_then_avoids_upload_on_mobile', async ({ page }, testInfo) => {
  // Arrange
  await page.setViewportSize({ width: 320, height: 720 })
  const requests: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    requests.push(route.request().method())
    return route.fulfill({ json: { ready: true, busy: true } })
  })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const input = page.getByLabel('Audio file', { exact: true })
  const action = page.getByRole('button', { name: 'Transcribe', exact: true })
  // Act & Assert
  await input.setInputFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(61) })
  await expect(page.getByRole('alert')).toContainText('60 seconds')
  await expect(action).toBeDisabled()
  expect(requests).toEqual([])
  await input.setInputFiles({ name: 'minute.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(60) })
  await action.click()
  await expect(page.getByRole('alert')).toContainText('one file at a time')
  await expect(page.getByRole('alert')).toContainText('free allowance')
  await expect(action).toBeEnabled()
  await expect(page.locator('.filename')).toContainText('minute.wav')
  expect(requests).toEqual(['GET'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.screenshot({ path: testInfo.outputPath('busy-mobile.png') })
})

test('test_audio_studio_when_tab_replaced_then_resumes_accepted_job_without_reupload', async ({ page, context }) => {
  // Arrange
  const result = buildAudioScoreFixture()
  delete result.referenceAudio
  const job = { id: 'resume', title: result.title, stage: 'separate-piano', status: 'running' }
  let done = false
  let submissions = 0
  await context.route('**/api/ready', route => route.fulfill({ json: { ready: true, busy: false } }))
  await context.route('**/api/audio-scores', route => {
    submissions++
    return route.fulfill({ status: 202, json: job })
  })
  await context.route('**/api/audio-scores/resume', route => route.fulfill({
    json: done ? { ...job, status: 'succeeded', result } : job,
  }))
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: 'resume.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(2),
  })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Separating piano')
  // Act
  await page.close()
  done = true
  const next = await context.newPage()
  await next.goto('/')
  // Assert
  await expect(next.locator('.score-title h2')).toHaveText(result.title)
  expect(submissions).toBe(1)
  expect(await next.evaluate(() => localStorage.getItem('audio-score-job'))).toBeNull()
})
