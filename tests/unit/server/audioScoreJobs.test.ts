import { UploadDurationError } from '../../../shared/audio-transcription/uploadWav'
import { mkdtemp, mkdir, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { buildAudioWavFixture, readPianoFlac } from '../../fixtures/audioScore'
import { createAudioScoreJobs, type AudioScoreWorker } from '../../../server/services/audioScoreJobs'

const directories: string[] = []
const wav = Buffer.from('RIFF0000WAVEtest')
const score = {
  title: 'Test', tempo: 72,
  version: { measures: [{
    index: 1, lyrics: [],
    staves: ['treble', 'bass'].map(id => ({ id, clef: id, voices: [{ id: '1', events: [
      { startBeat: 1, durationBeats: 4, notes: [{ pitch: 'C4' }] },
    ] }] })),
  }] },
  referenceAudio: { src: 'piano.flac', sourceBpm: 72, scoreStartSeconds: 2, beatSeconds: [2, 3] },
}

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function createJobs(worker: AudioScoreWorker, maxBytes = 1024) {
  const root = await mkdtemp(join(tmpdir(), 'audio-jobs-test-'))
  directories.push(root)
  return createAudioScoreJobs({ root, worker, maxBytes })
}

test('test_submit_when_valid_wav_then_reports_progress_and_serves_validated_result', async () => {
  // Arrange
  const jobs = await createJobs(async ({ outputDirectory, onStage }) => {
    onStage('transcribe-midi')
    await mkdir(outputDirectory, { recursive: true })
    await writeFile(join(outputDirectory, 'score.json'), JSON.stringify(score))
    await writeFile(join(outputDirectory, 'piano.flac'), readPianoFlac())
  })
  // Act
  const job = await jobs.submit('楓.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(job.id).status).toBe('succeeded'))
  // Assert
  expect(jobs.get(job.id).result?.title).toBe('楓')
  expect(jobs.get(job.id).result?.referenceAudio).toEqual({
    ...score.referenceAudio, src: `/api/audio-scores/${job.id}/audio`,
  })
  expect(await jobs.audioPath(job.id)).toContain(job.id)
})

test('test_submit_when_score_ready_then_logs_only_short_job_code_and_stage_timings', async () => {
  // Arrange
  const stages = [
    { stage: 'separate-piano', durationSeconds: 12.5 },
    { stage: 'build-score', durationSeconds: 0.04 },
  ]
  const jobs = await createJobs(async ({ outputDirectory }) => {
    await writeOutputs(outputDirectory)
    await writeFile(join(outputDirectory, 'report.json'), JSON.stringify({ input: 'private.wav', stages }))
  })
  const mock_log = vi.spyOn(console, 'info').mockImplementation(() => {})

  // Act
  const { id } = await jobs.submit('private.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('succeeded'))

  // Assert
  expect(mock_log).toHaveBeenCalledTimes(1)
  expect(JSON.parse(mock_log.mock.calls[0]![0])).toEqual({ job: id.slice(0, 8), stages })
})

test('test_submit_when_timing_report_is_unreadable_then_still_serves_score', async () => {
  // Arrange
  const jobs = await createJobs(async ({ outputDirectory }) => {
    await writeOutputs(outputDirectory)
    await writeFile(join(outputDirectory, 'report.json'), '{')
  })
  const mock_warning = vi.spyOn(console, 'warn').mockImplementation(() => {})

  // Act
  const { id } = await jobs.submit('private.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('succeeded'))

  // Assert
  expect(jobs.get(id).result?.title).toBe('private')
  expect(mock_warning).toHaveBeenCalledWith('[audio-score] timings unavailable', id.slice(0, 8))
})

test.each(['../escape.wav', 'x.mp3', '.wav', 'a\\b.wav'])('test_submit_when_filename_is_%s_then_rejects_before_running', async (name) => {
  // Arrange
  const worker = vi.fn()
  const jobs = await createJobs(worker)
  // Act & Assert
  await expect(jobs.submit(name, [wav])).rejects.toMatchObject({ statusCode: 400 })
  expect(worker).not.toHaveBeenCalled()
})

test.each([Buffer.from('not a wav'), Buffer.alloc(40)])('test_submit_when_invalid_or_oversized_data_then_releases_capacity', async (bytes) => {
  // Arrange
  const worker = vi.fn().mockRejectedValue(new Error('model failed'))
  const jobs = await createJobs(worker, 30)
  // Act & Assert
  await expect(jobs.submit('x.wav', [bytes])).rejects.toMatchObject({ statusCode: expect.any(Number) })
  const retry = await jobs.submit('x.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(retry.id).status).toBe('failed'))
})

test('test_submit_when_worker_fails_then_exposes_safe_error_and_allows_retry', async () => {
  // Arrange
  const mock_error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const jobs = await createJobs(async () => { throw new Error('/private/model/path') })
  // Act
  const job = await jobs.submit('x.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(job.id).status).toBe('failed'))
  // Assert
  expect(jobs.get(job.id)).not.toHaveProperty('error')
  expect(jobs.get(job.id).errorCode).toBe('TRANSCRIPTION_FAILED')
  expect(mock_error).toHaveBeenCalledWith('[audio-score]', job.id.slice(0, 8), 'starting', 'Error')
  await expect(jobs.audioPath(job.id)).rejects.toMatchObject({ statusCode: 409 })
  const retry = await jobs.submit('x.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(retry.id).status).toBe('failed'))
})

const stub_runningWorker: AudioScoreWorker = ({ signal, onStage }) => new Promise<void>(resolve => {
  onStage('separate-piano')
  signal.addEventListener('abort', () => resolve(), { once: true })
})

test('test_cancel_when_processing_then_aborts_worker_without_publishing_partial_score', async () => {
  // Arrange
  const jobs = await createJobs(stub_runningWorker)
  const { id } = await jobs.submit('song.wav', [wav])
  // Act
  await jobs.cancel(id)
  // Assert
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('cancelled'))
  expect(jobs.get(id).stage).toBe('separate-piano')
  expect(jobs.get(id).result).toBeUndefined()
})

test('test_remove_when_running_then_rejects_cleanup_without_cancelling', async () => {
  // Arrange
  const jobs = await createJobs(stub_runningWorker)
  const { id } = await jobs.submit('song.wav', [wav])
  try {
    // Act & Assert
    await expect(jobs.remove(id)).rejects.toMatchObject({ statusCode: 409 })
    expect(jobs.get(id).status).toBe('running')
    await expect(jobs.submit('another.wav', [wav])).rejects.toMatchObject({ statusCode: 409 })
  } finally {
    await jobs.cancel(id)
  }
})

test('test_remove_when_job_finished_then_deletes_job_and_its_files', async () => {
  // Arrange
  const jobs = await createJobs(async ({ outputDirectory }) => {
    await mkdir(outputDirectory, { recursive: true })
    await writeFile(join(outputDirectory, 'score.json'), JSON.stringify(score))
    await writeFile(join(outputDirectory, 'piano.flac'), readPianoFlac())
  })
  const { id } = await jobs.submit('song.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('succeeded'))
  // Act
  await jobs.remove(id)
  // Assert
  expect(() => jobs.get(id)).toThrowError(expect.objectContaining({ statusCode: 404 }))
  await expect(readdir(directories.at(-1)!)).resolves.toEqual([])
})

const HOUR = 60 * 60 * 1000
const twoHoursAgo = () => new Date(Date.now() - 2 * HOUR)

async function writeOutputs(outputDirectory: string) {
  await mkdir(outputDirectory, { recursive: true })
  await writeFile(join(outputDirectory, 'score.json'), JSON.stringify(score))
  await writeFile(join(outputDirectory, 'piano.flac'), readPianoFlac())
}

test('test_removeExpired_when_job_ended_over_an_hour_ago_then_deletes_it', async () => {
  // Arrange
  const jobs = await createJobs(async ({ outputDirectory }) => writeOutputs(outputDirectory))
  const { id } = await jobs.submit('song.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('succeeded'))
  // Act
  await jobs.removeExpired(new Date(Date.now() + 61 * 60 * 1000))
  // Assert
  expect(() => jobs.get(id)).toThrowError(expect.objectContaining({ statusCode: 404 }))
  await expect(readdir(directories.at(-1)!)).resolves.toEqual([])
})

test('test_removeExpired_when_long_job_ended_within_an_hour_then_keeps_it', async () => {
  // Arrange: the job started two hours ago but has just ended.
  const jobs = await createJobs(async ({ inputPath, outputDirectory }) => {
    await writeOutputs(outputDirectory)
    await utimes(dirname(inputPath), twoHoursAgo(), twoHoursAgo())
  })
  const { id } = await jobs.submit('song.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('succeeded'))
  // Act
  await jobs.removeExpired(new Date(Date.now() + 59 * 60 * 1000))
  // Assert
  expect(jobs.get(id).status).toBe('succeeded')
})

test('test_removeExpired_when_job_still_running_then_keeps_it', async () => {
  // Arrange
  const jobs = await createJobs(stub_runningWorker)
  const { id } = await jobs.submit('song.wav', [wav])
  try {
    await utimes(join(directories.at(-1)!, id), twoHoursAgo(), twoHoursAgo())
    // Act
    await jobs.removeExpired(new Date())
    // Assert
    expect(jobs.get(id).status).toBe('running')
  } finally {
    await jobs.cancel(id)
  }
})

test('test_removeExpired_when_folder_left_by_restart_is_over_an_hour_old_then_deletes_it', async () => {
  // Arrange: a restart during transcription leaves a folder no job knows about.
  const jobs = await createJobs(vi.fn())
  const orphan = join(directories.at(-1)!, '00000000-0000-4000-8000-000000000000')
  await mkdir(orphan)
  await utimes(orphan, twoHoursAgo(), twoHoursAgo())
  // Act
  await jobs.removeExpired(new Date())
  // Assert
  await expect(readdir(directories.at(-1)!)).resolves.toEqual([])
})

test('test_get_when_unknown_id_then_returns_not_found', async () => {
  // Arrange
  const jobs = await createJobs(vi.fn())
  // Act & Assert
  expect(() => jobs.get('../x')).toThrowError(expect.objectContaining({ statusCode: 404 }))
})

test('test_submit_when_worker_exits_without_complete_artifacts_then_marks_job_failed', async () => {
  // Arrange
  const jobs = await createJobs(async () => {})
  // Act
  const job = await jobs.submit('empty.wav', [wav])
  // Assert
  await vi.waitFor(() => expect(jobs.get(job.id).status).toBe('failed'))
  expect(jobs.get(job.id).result).toBeUndefined()
})

test('test_submit_when_processing_times_out_then_aborts_worker_and_reports_failure', async () => {
  // Arrange
  const worker: AudioScoreWorker = ({ signal }) => new Promise(resolve => signal.addEventListener('abort', () => resolve()))
  const jobs = await createJobs(worker)
  vi.useFakeTimers()
  try {
    const job = await jobs.submit('long.wav', [wav])
    // Act
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    // Assert
    expect(jobs.get(job.id).status).toBe('failed')
    expect(jobs.get(job.id)).not.toHaveProperty('error')
    expect(jobs.get(job.id).errorCode).toBe('TRANSCRIPTION_TIMEOUT')
  } finally { vi.useRealTimers() }
})

test('test_load_when_server_restarted_then_restores_finished_score_from_disk', async () => {
  // Arrange
  const jobs = await createJobs(async ({ outputDirectory }) => {
    await mkdir(outputDirectory, { recursive: true })
    await writeFile(join(outputDirectory, 'score.json'), JSON.stringify(score))
    await writeFile(join(outputDirectory, 'piano.flac'), readPianoFlac())
  })
  const { id } = await jobs.submit('song.wav', [wav])
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('succeeded'))
  const restarted = createAudioScoreJobs({ root: directories.at(-1)!, worker: vi.fn() })

  // Act
  const restored = await restarted.load(id)

  // Assert
  expect(restored.result?.version.measures[0]).toEqual(score.version.measures[0])
  expect(await restarted.audioPath(id)).toContain(id)
  await expect(restarted.load('../unsafe')).rejects.toMatchObject({ statusCode: 404 })
})

test('test_submit_when_wav_exceeds_duration_then_rejects_before_worker_and_releases_capacity', async () => {
  // Arrange
  const mock_worker = vi.fn().mockResolvedValue(undefined)
  const jobs = await createJobs(mock_worker, 25_000_000)
  // Act & Assert
  await expect(jobs.submit('long.wav', [buildAudioWavFixture(61)])).rejects.toMatchObject({
    statusCode: 400, message: expect.stringContaining('60 seconds'),
  })
  expect(mock_worker).not.toHaveBeenCalled()
  const job = await jobs.submit('limit.wav', [buildAudioWavFixture(60)])
  await vi.waitFor(() => expect(jobs.get(job.id).status).toBe('failed'))
  expect(mock_worker).toHaveBeenCalledOnce()
})

test('test_submit_when_normalized_wav_too_long_then_explains_limit_and_releases_capacity', async () => {
  // Arrange
  const jobs = await createJobs(async () => { throw new UploadDurationError() })
  // Act
  const job = await jobs.submit('long.wav', [wav])
  // Assert
  await vi.waitFor(() => expect(jobs.get(job.id).status).toBe('failed'))
  expect(jobs.get(job.id)).not.toHaveProperty('error')
  expect(jobs.get(job.id).errorCode).toBe('WAV_TOO_LONG')
  expect(jobs.busy).toBe(false)
})

test('test_submit_when_stream_crosses_byte_limit_then_reports_413_and_releases_capacity', async () => {
  // Arrange
  const mock_worker = vi.fn()
  const jobs = await createJobs(mock_worker, wav.length)
  // Act & Assert
  await expect(jobs.submit('large.wav', [wav, new Uint8Array(1)])).rejects.toMatchObject({
    statusCode: 413, message: expect.stringContaining('25 MB'),
  })
  expect(jobs.busy).toBe(false)
  expect(mock_worker).not.toHaveBeenCalled()
})
