import { randomUUID } from 'node:crypto'
import { createWriteStream, utimesSync } from 'node:fs'
import { mkdir, open, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createError } from 'h3'
import { z } from 'zod'
import { PIANO_AUDIO_FILE } from '../../shared/audio/referenceAudio'
import { AUDIO_DURATION_ERROR, UploadDurationError, WAV_HEADER_BYTES, uploadWavError } from '../../shared/audio-transcription/uploadWav'
import { AUDIO_BUSY_MESSAGE, AUDIO_SIZE_ERROR, isJobActive, MAX_AUDIO_UPLOAD_BYTES, type AudioScoreJob } from '../../shared/audio-transcription/job'
import { parseScoreData } from '../../shared/schemas/scoreData'

export type AudioScoreWorker = (options: {
  inputPath: string
  outputDirectory: string
  signal: AbortSignal
  onStage: (stage: string) => void
}) => Promise<void>

interface JobRecord {
  state: AudioScoreJob
  directory: string
  outputDirectory: string
  controller: AbortController
}

interface JobOptions {
  root: string
  worker: AudioScoreWorker
  maxBytes?: number
}

/** Jobs the browser never deleted are removed this long after they end. */
const JOB_RETENTION_MS = 60 * 60 * 1000

export function createAudioScoreJobs(options: JobOptions) {
  const records = new Map<string, JobRecord>()
  let activeId: string | null = null

  function record(id: string): JobRecord {
    const value = records.get(id)
    if (!value) throw createError({ statusCode: 404, message: 'Job not found. Please upload again.' })
    return value
  }

  async function execute(job: JobRecord, inputPath: string): Promise<void> {
    const timer = setTimeout(() => job.controller.abort('timeout'), 30 * 60 * 1000)
    try {
      await options.worker({
        inputPath, outputDirectory: job.outputDirectory, signal: job.controller.signal,
        onStage: stage => { job.state.stage = stage },
      })
      if (job.controller.signal.aborted) return
      const result = await readResult(job)
      await logStageTimings(job)
      if (job.controller.signal.aborted) return
      job.state.result = result
      job.state.status = 'succeeded'
    } catch (error) {
      if (!job.controller.signal.aborted) {
        console.error('[audio-score]', job.state.id.slice(0, 8), job.state.stage, error instanceof Error ? error.name : 'Error')
        job.state.status = 'failed'
        job.state.error = error instanceof UploadDurationError ? AUDIO_DURATION_ERROR
          : job.state.stage === 'normalize-audio' ? 'Could not read this WAV. Choose another file.'
          : 'Transcription failed. Please try again.'
      }
    } finally {
      clearTimeout(timer)
      if (job.controller.signal.aborted) {
        delete job.state.result
        const timedOut = job.controller.signal.reason === 'timeout'
        job.state.status = timedOut ? 'failed' : 'cancelled'
        if (timedOut) job.state.error = 'Stopped after 30 minutes. Try a shorter recording.'
      }
      // The folder's modification time records when the job ended, for removeExpired.
      // Synchronous, so the job's final status and a free slot appear together.
      const ended = new Date()
      utimesSync(job.directory, ended, ended)
      activeId = null
    }
  }

  async function submit(filename: string, source: Iterable<Uint8Array> | AsyncIterable<Uint8Array>): Promise<AudioScoreJob> {
    const title = validateFilename(filename)
    if (activeId) throw createError({ statusCode: 409, message: AUDIO_BUSY_MESSAGE, data: { message: AUDIO_BUSY_MESSAGE } })
    const id = randomUUID()
    const directory = join(options.root, id)
    const job: JobRecord = {
      directory, outputDirectory: join(directory, '.audio-score', title),
      state: { id, title, status: 'uploading', stage: 'uploading' }, controller: new AbortController(),
    }
    activeId = id
    records.set(id, job)
    try {
      await mkdir(directory, { recursive: true })
      const inputPath = join(directory, `${title}.wav`)
      await saveUpload(source, inputPath, options.maxBytes ?? MAX_AUDIO_UPLOAD_BYTES)
      job.state.status = 'running'
      job.state.stage = 'starting'
      void execute(job, inputPath)
      return { ...job.state }
    } catch (error) {
      records.delete(id)
      activeId = null
      await rm(directory, { recursive: true, force: true })
      throw error
    }
  }

  async function cancel(id: string): Promise<AudioScoreJob> {
    const job = await findJob(id)
    if (job.state.status === 'running') job.controller.abort('cancelled')
    return { ...job.state }
  }

  async function remove(id: string): Promise<void> {
    const job = await findJob(id)
    if (isJobActive(job.state)) {
      throw createError({ statusCode: 409, message: 'Transcription is still in progress.' })
    }
    records.delete(id)
    await rm(job.directory, { recursive: true, force: true })
  }

  /** Folders without a job, left by a restart during transcription, expire from their last write. */
  async function removeExpired(now: Date = new Date()): Promise<void> {
    const entries = await readdir(options.root, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === activeId) continue
      const directory = join(options.root, entry.name)
      if (now.getTime() - (await stat(directory)).mtimeMs <= JOB_RETENTION_MS) continue
      records.delete(entry.name)
      await rm(directory, { recursive: true, force: true })
    }
  }

  async function findJob(id: string): Promise<JobRecord> {
    const current = records.get(id)
    if (current) return current
    const notFound = () => createError({ statusCode: 404, message: 'Score not found.' })
    if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) throw notFound()
    const directory = join(options.root, id)
    const scores = join(directory, '.audio-score')
    try {
      const entries = (await readdir(scores, { withFileTypes: true })).filter(entry => entry.isDirectory())
      if (entries.length !== 1) throw notFound()
      const title = entries[0]!.name
      const restored: JobRecord = {
        directory, outputDirectory: join(scores, title), controller: new AbortController(),
        state: { id, title, status: 'succeeded', stage: 'build-score' },
      }
      restored.state.result = await readResult(restored)
      if (!records.has(id)) records.set(id, restored)
      return record(id)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw notFound()
      throw error
    }
  }

  return {
    get busy() { return activeId !== null },
    submit,
    cancel,
    load: async (id: string): Promise<AudioScoreJob> => ({ ...(await findJob(id)).state }),
    get: (id: string): AudioScoreJob => ({ ...record(id).state }),
    remove,
    removeExpired,
    close: (): void => { for (const job of records.values()) job.controller.abort('shutdown') },
    audioPath: async (id: string): Promise<string> => {
      const job = await findJob(id)
      if (job.state.status !== 'succeeded') throw createError({ statusCode: 409, message: 'Transcription is not ready yet.' })
      return join(job.outputDirectory, PIANO_AUDIO_FILE)
    },
  }
}

function validateFilename(filename: string): string {
  if (!filename.toLowerCase().endsWith('.wav') || /[/\\\x00-\x1f]/.test(filename) || filename.length > 120) {
    throw createError({ statusCode: 400, message: 'Choose a WAV file.' })
  }
  const title = filename.slice(0, -4).trim()
  if (!title || title === '.' || title === '..') throw createError({ statusCode: 400, message: 'A file name is required.' })
  return title
}

async function saveUpload(source: Iterable<Uint8Array> | AsyncIterable<Uint8Array>, path: string, maxBytes: number): Promise<void> {
  let size = 0
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length
      callback(size > maxBytes ? createError({ statusCode: 413, message: AUDIO_SIZE_ERROR }) : null, chunk)
    },
  })
  await pipeline(Readable.from(source), limit, createWriteStream(path, { flags: 'wx' }))
  const file = await open(path, 'r')
  try {
    const header = Buffer.alloc(Math.min(size, WAV_HEADER_BYTES))
    const { bytesRead } = await file.read(header, 0, header.length, 0)
    const problem = uploadWavError(header.subarray(0, bytesRead), size)
    if (problem) throw createError({
      statusCode: 400, message: problem,
      data: { code: problem === AUDIO_DURATION_ERROR ? 'WAV_TOO_LONG' : 'INVALID_WAV' },
    })
  } finally { await file.close() }
}

const timingReport = z.object({
  stages: z.array(z.object({ stage: z.string(), durationSeconds: z.number().nonnegative() })).min(1),
})

async function logStageTimings(job: JobRecord): Promise<void> {
  const code = job.state.id.slice(0, 8)
  try {
    const report = await readFile(join(job.outputDirectory, 'report.json'), 'utf8')
    const { stages } = timingReport.parse(JSON.parse(report))
    console.info(JSON.stringify({ job: code, stages }))
  } catch {
    // A missing report must not prevent the browser from saving a valid score.
    console.warn('[audio-score] timings unavailable', code)
  }
}

async function readResult(job: JobRecord) {
  const result = parseScoreData(JSON.parse(await readFile(join(job.outputDirectory, 'score.json'), 'utf8')))
  if (!result.referenceAudio || (await stat(join(job.outputDirectory, PIANO_AUDIO_FILE))).size === 0) {
    throw new Error('Transcription did not produce reference audio')
  }
  return {
    ...result, title: job.state.title,
    referenceAudio: { ...result.referenceAudio, src: `/api/audio-scores/${job.state.id}/audio` },
  }
}
