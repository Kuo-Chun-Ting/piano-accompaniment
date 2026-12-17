import { createServer, type Server } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, createRouter, toNodeListener } from 'h3'
import { afterEach, expect, test, vi } from 'vitest'
import ready from '../../../server/api/ready.get'
import upload from '../../../server/api/audio-scores/index.post'
import status from '../../../server/api/audio-scores/[id].get'
import cancel from '../../../server/api/audio-scores/[id]/cancel.post'
import audio from '../../../server/api/audio-scores/[id]/audio'
import { createAudioScoreJobs, type AudioScoreWorker } from '../../../server/services/audioScoreJobs'
import { buildAudioScoreFixture, buildAudioWavFixture, readPianoFlac } from '../../fixtures/audioScore'

let server: Server | undefined
let root: string | undefined
const globals = globalThis as typeof globalThis & { audioScoreJobs?: ReturnType<typeof createAudioScoreJobs> }
afterEach(async () => {
  globals.audioScoreJobs?.close()
  delete globals.audioScoreJobs
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()))
  if (root) await rm(root, { recursive: true, force: true })
})

async function startScoreApi(flac: Buffer): Promise<string> {
  root = await mkdtemp(join(tmpdir(), 'audio-api-test-'))
  const stub_worker: AudioScoreWorker = async ({ outputDirectory }) => {
    await mkdir(outputDirectory, { recursive: true })
    await writeFile(join(outputDirectory, 'score.json'), JSON.stringify(buildAudioScoreFixture()))
    await writeFile(join(outputDirectory, 'piano.flac'), flac)
  }
  globals.audioScoreJobs = createAudioScoreJobs({ root, worker: stub_worker })
  const router = createRouter()
    .post('/api/audio-scores', upload)
    .get('/api/audio-scores/:id', status)
    .get('/api/audio-scores/:id/audio', audio)
    .post('/api/audio-scores/:id/cancel', cancel)
  server = createServer(toNodeListener(createApp().use(router)))
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as { port: number }).port}/api/audio-scores`
}

async function uploadScore(url: string): Promise<{ status: number, jobUrl: string }> {
  const response = await fetch(url, {
    method: 'POST', body: new Uint8Array(buildAudioWavFixture(1)).buffer,
    headers: { 'Content-Type': 'audio/wav', 'X-Audio-Filename': encodeURIComponent('楓.wav') },
  })
  const { id } = await response.json()
  const jobUrl = `${url}/${id}`
  await vi.waitFor(async () => {
    const progress = await fetch(jobUrl)
    expect(await progress.json()).toMatchObject({ status: 'succeeded' })
  })
  return { status: response.status, jobUrl }
}

test('test_audioScoreApi_when_wav_uploaded_then_polls_result_and_serves_seekable_audio', async () => {
  // Arrange
  const flac = readPianoFlac()
  const url = await startScoreApi(flac)
  // Act
  const { status, jobUrl } = await uploadScore(url)
  const part = await fetch(jobUrl + '/audio', { headers: { Range: 'bytes=1000-1999' } })
  const unknown = await fetch(url + '/unknown/audio')
  // Assert
  expect(status).toBe(202)
  expect(part.status).toBe(206)
  expect(part.headers.get('content-type')).toBe('audio/flac')
  expect(part.headers.get('content-range')).toBe(`bytes 1000-1999/${flac.length}`)
  expect(Buffer.from(await part.arrayBuffer())).toEqual(flac.subarray(1000, 2000))
  expect(unknown.status).toBe(404)
})

test('test_cancel_when_job_already_succeeded_then_preserves_score_and_audio', async () => {
  // Arrange
  const flac = readPianoFlac()
  const url = await startScoreApi(flac)
  const { jobUrl } = await uploadScore(url)
  // Act
  const response = await fetch(jobUrl + '/cancel', { method: 'POST' })
  const track = await fetch(jobUrl + '/audio')
  // Assert
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ status: 'succeeded', result: { title: '楓' } })
  expect(track.status).toBe(200)
  expect(Buffer.from(await track.arrayBuffer())).toEqual(flac)
})

test('test_ready_when_service_started_then_returns_uncached_readiness_without_creating_job', async () => {
  // Arrange
  const router = createRouter().get('/api/ready', ready)
  server = createServer(toNodeListener(createApp().use(router)))
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))

  // Act
  const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/ready`)

  // Assert
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ ready: true, busy: false })
  expect(globals.audioScoreJobs).toBeUndefined()
})

test('test_ready_when_processing_then_reports_busy_and_keeps_upload_conflict_guard', async () => {
  // Arrange
  root = await mkdtemp(join(tmpdir(), 'audio-api-test-'))
  const jobs = globals.audioScoreJobs = createAudioScoreJobs({ root, worker: async () => new Promise(() => {}) })
  await jobs.submit('private.wav', [buildAudioWavFixture(1)])
  const router = createRouter().get('/api/ready', ready).post('/api/audio-scores', upload)
  server = createServer(toNodeListener(createApp().use(router)))
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  // Act
  const response = await fetch(origin + '/api/ready')
  const conflict = await fetch(origin + '/api/audio-scores', {
    method: 'POST', headers: { 'Content-Type': 'audio/wav', 'X-Audio-Filename': 'second.wav' },
    body: new Uint8Array(buildAudioWavFixture(1)),
  })
  // Assert
  expect(await response.json()).toEqual({ ready: true, busy: true })
  expect(conflict.status).toBe(409)
  expect(await conflict.text()).toContain('one file at a time')
})

test('test_audioScoreApi_when_direct_upload_at_byte_limit_then_checks_content_length_and_actual_duration', async () => {
  // Arrange
  root = await mkdtemp(join(tmpdir(), 'audio-api-test-'))
  const worker = vi.fn(async () => { throw new Error('No models in API tests') })
  const jobs = globals.audioScoreJobs = createAudioScoreJobs({ root, worker })
  server = createServer(toNodeListener(createApp().use(createRouter().post('/api/audio-scores', upload))))
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/audio-scores`
  const submit = (body: Uint8Array<ArrayBuffer>) => fetch(url, {
    method: 'POST', body, headers: { 'Content-Type': 'audio/wav', 'X-Audio-Filename': 'sample.wav' },
  })
  const short = new Uint8Array(25_000_001)
  short.set(buildAudioWavFixture(1))

  // Act & Assert
  expect((await submit(short)).status).toBe(413)
  const long = await submit(new Uint8Array(buildAudioWavFixture(61)))
  expect(long.status).toBe(400)
  expect((await long.json()).data.code).toBe('WAV_TOO_LONG')
  expect(worker).not.toHaveBeenCalled()
  expect((await submit(short.subarray(0, 25_000_000))).status).toBe(202)
  await vi.waitFor(() => expect(jobs.busy).toBe(false))
  expect(worker).toHaveBeenCalledOnce()
})
