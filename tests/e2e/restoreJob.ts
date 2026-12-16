import type { Page } from '../fixtures/site'
import { buildAudioScoreFixture, completedJob, readPianoFlac } from '../fixtures/audioScore'

// Hand over the fixture once. Subsequent reloads must read the saved score.
export async function restoreJob(page: Page, result = buildAudioScoreFixture(), piano = readPianoFlac()): Promise<void> {
  const id = 'fixture'
  await page.route('**/piano.flac', route => route.fulfill({ contentType: 'audio/flac', body: piano }), { times: 1 })
  let delivered = false
  await page.route('**/api/audio-scores/' + id, route => {
    if (route.request().method() === 'DELETE') return route.fulfill({ status: 204 })
    if (delivered) return route.fulfill({ status: 404 })
    delivered = true
    return route.fulfill({ json: completedJob(id, result) })
  })
  const seed = await page.addInitScript(jobId => localStorage.setItem('audio-score-job', JSON.stringify({ id: jobId, acceptedAt: Date.now() })), id)
  await page.goto('/')
  await seed.dispose()
}
