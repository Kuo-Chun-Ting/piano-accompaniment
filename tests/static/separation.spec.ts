import { readFile } from 'node:fs/promises'
import { backend, expect, test } from '../fixtures/site'
import { buildAudioWavFixture, runningJob } from '../fixtures/audioScore'

test('test_staticSite_when_transcribed_then_reopens_and_transfers_library_without_api', async ({ page, request }) => {
  test.setTimeout(90_000)
  const calls: string[] = []
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/api/')) calls.push(req.method() + ' ' + path)
  })

  // Act & Assert: a stale bookmark and local file selection must not wake the service.
  await page.goto('/?score=missing')
  await expect(page).toHaveURL('/')
  await page.getByLabel('Audio file', { exact: true }).setInputFiles({
    name: 'song.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(4),
  })
  await expect(page.getByText('song.wav')).toBeVisible()
  expect(calls).toEqual([])
  const ready = page.waitForResponse('**/api/ready')
  const accepted = page.waitForResponse('**/api/audio-scores')
  const audio = page.waitForResponse('**/api/audio-scores/*/audio', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  expect(await (await ready).json()).toEqual({ ready: true, busy: false })
  const upload = await accepted
  expect(upload.status()).toBe(202)
  expect(upload.request().headers()['x-audio-filename']).toBe('song.wav')
  expect(upload.request().postDataBuffer()?.subarray(0, 4).toString()).toBe('RIFF')
  const job = await upload.json()
  expect(job.title).toBe('song')
  const jobPath = '/api/audio-scores/' + job.id
  const track = await audio
  expect(new URL(track.url()).pathname).toBe(jobPath + '/audio')
  expect(track.status()).toBe(200)
  expect(track.headers()['content-type']).toBe('audio/flac')
  await expect(page.locator('.score-title h2')).toHaveText(job.title)
  await expect.poll(() => calls.slice(-2)).toEqual(['GET ' + jobPath + '/audio', 'DELETE ' + jobPath])
  expect(calls.slice(0, 2)).toEqual(['GET /api/ready', 'POST /api/audio-scores'])
  expect(calls.slice(2, -2)).toContain('GET ' + jobPath)
  await expect.poll(async () => (await request.get(backend + jobPath)).status()).toBe(404)

  // Act & Assert: the bookmark reads IndexedDB and the exported library moves to a different origin.
  await page.route('**/api/**', route => route.abort())
  calls.length = 0
  await page.reload()
  await expect(page.locator('.score-title h2')).toHaveText(job.title)
  await page.getByRole('button', { name: 'Scores', exact: true }).click()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()
  const library = await (await download).path()
  const { scores } = JSON.parse(await readFile(library, 'utf8'))
  const stored = Buffer.from(scores[0].source.referenceAudio.src.split(',')[1], 'base64')
  expect(stored.subarray(0, 4).toString()).toBe('fLaC')
  expect(stored.length).toBe(Number(track.headers()['content-length']))
  await page.goto('http://localhost:3500/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await expect(page.locator('[data-test=score-tile]')).toHaveCount(0)
  await page.locator('input[accept*=json]').setInputFiles(library)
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
    return route.fulfill({ status: 202, json: runningJob('second', 'mine') })
  })
  await page.route(origin + '/api/audio-scores/second', route => route.fulfill({
    json: runningJob('second', 'mine', 'separate-piano'),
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
