import { readFile } from 'node:fs/promises'
import { backend, expect, test } from '../fixtures/site'
import { buildAudioWavFixture } from '../fixtures/audioScore'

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
    name: '楓.wav', mimeType: 'audio/wav', buffer: buildAudioWavFixture(4),
  })
  await expect(page.getByText('楓.wav')).toBeVisible()
  expect(calls).toEqual([])
  const ready = page.waitForResponse('**/api/ready')
  const accepted = page.waitForResponse('**/api/audio-scores')
  const audio = page.waitForResponse('**/api/audio-scores/*/audio', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Transcribe', exact: true }).click()
  expect(await (await ready).json()).toEqual({ ready: true, busy: false })
  const upload = await accepted
  expect(upload.status()).toBe(202)
  expect(upload.request().headers()['x-audio-filename']).toBe(encodeURIComponent('楓.wav'))
  expect(upload.request().postDataBuffer()?.subarray(0, 4).toString()).toBe('RIFF')
  const job = await upload.json()
  expect(job.title).toBe('楓')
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
  await page.getByRole('button', { name: 'Score Shelf', exact: true }).click()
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
  await expect.poll(async () => Number(await page.getByLabel('Playback progress').inputValue())).toBeGreaterThan(0)
  expect(calls).toEqual([])
})
