import { expect, test } from '@playwright/test'
import { buildAudioScoreFixture, buildAudioWavFixture, readPianoFlac } from '../fixtures/audioScore'

test('test_staticSite_when_transcribed_then_reopens_and_transfers_library_without_api', async ({ page }) => {
  // Arrange: intercept every API call, including requests to a misconfigured origin.
  const origin = new URL(process.env.STATIC_API_ORIGIN!).origin
  const calls: string[] = []
  const result = buildAudioScoreFixture()
  const jobPath = '/api/audio-scores/fixture'
  result.referenceAudio!.src = jobPath + '/audio'
  const job = { id: 'fixture', title: result.title }
  let offline = false
  await page.route('**/api/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const call = request.method() + ' ' + url.pathname
    calls.push(call)
    expect(url.origin).toBe(origin)
    if (offline) return route.abort()
    if (call === 'GET /api/ready') return route.fulfill({ json: { ready: true } })
    if (call === 'POST /api/audio-scores') {
      expect(request.headers()['x-audio-filename']).toBe('song.wav')
      expect(request.postDataBuffer()?.subarray(0, 4).toString()).toBe('RIFF')
      return route.fulfill({ status: 202, json: { ...job, status: 'running', stage: 'starting' } })
    }
    if (call === 'GET ' + jobPath) return route.fulfill({ json: { ...job, status: 'succeeded', result } })
    if (call === 'GET ' + jobPath + '/audio') return route.fulfill({ contentType: 'audio/flac', body: readPianoFlac() })
    if (call === 'DELETE ' + jobPath) return route.fulfill({ status: 202, json: { ok: true } })
    return route.abort()
  })

  // Act & Assert: a stale bookmark and local file selection must not wake the service.
  await page.goto('/?score=missing')
  await expect(page).toHaveURL('/')
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: 'song.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(1),
  })
  await expect(page.getByText('song.wav')).toBeVisible()
  expect(calls).toEqual([])
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  await expect(page.locator('.score-title h2')).toHaveText(job.title)
  await expect.poll(() => calls).toEqual([
    'GET /api/ready', 'POST /api/audio-scores', 'GET ' + jobPath, 'GET ' + jobPath + '/audio', 'DELETE ' + jobPath,
  ])

  // Act & Assert: the bookmark reads IndexedDB and the exported library moves to a different origin.
  offline = true
  calls.length = 0
  await page.reload()
  await expect(page.locator('.score-title h2')).toHaveText(job.title)
  await page.getByRole('button', { name: 'Scores', exact: true }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()
  const library = await download
  await page.goto('http://localhost:3500/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await expect(page.locator('[data-test=score-tile]')).toHaveCount(0)
  await page.locator('input[accept*=json]').setInputFiles(await library.path())
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click()
  await expect(page.locator('[data-test=score-tile] .title')).toHaveText(job.title)
  await page.reload()
  await page.locator('[data-test=score-tile] .open').click()
  await page.getByLabel('Playback source', { exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Original Piano' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  expect(calls).toEqual([])
})

test('test_staticSite_when_other_user_takes_slot_after_ready_then_keeps_file_and_retries_without_exposing_other_job', async ({ page }) => {
  // Arrange
  const origin = new URL(process.env.STATIC_API_ORIGIN!).origin
  let submissions = 0
  await page.route(origin + '/api/ready', route => route.fulfill({ json: { ready: true, busy: false } }))
  await page.route(origin + '/api/audio-scores', route => {
    submissions++
    if (submissions === 1) return route.fulfill({ status: 409, json: { message: 'private.wav' } })
    return route.fulfill({ status: 202, json: { id: 'second', title: 'mine', status: 'running', stage: 'starting' } })
  })
  await page.route(origin + '/api/audio-scores/second', route => route.fulfill({
    json: { id: 'second', title: 'mine', status: 'running', stage: 'separate-piano' },
  }))
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const start = page.getByRole('button', { name: 'Transcribe', exact: true })
  // Act & Assert
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: 'mine.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(1),
  })
  await start.click()
  await expect(page.getByRole('alert')).toContainText('one file at a time')
  await expect(page.getByRole('alert')).not.toContainText('private.wav')
  await expect(page.locator('.filename')).toHaveText('mine.wav')
  expect(submissions).toBe(1)
  await start.click()
  await expect(page.getByRole('status')).toContainText('Separating piano')
  expect(submissions).toBe(2)
})
