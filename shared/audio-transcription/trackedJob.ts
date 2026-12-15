import type { AudioScoreJob } from './job'

const NOTICE_KEY = 'audio-score-ended'
const STORAGE_KEY = 'audio-score-job'
// 30 minutes for processing and up to 60 minutes for retrieval.
const MAX_AGE_MS = 90 * 60_000

export function rememberJob(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ id, acceptedAt: Date.now() }))
  } catch { /* The current page can still poll without browser storage. */ }
}

export function trackedJobId(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const record = JSON.parse(raw)
    const age = Date.now() - record?.acceptedAt
    if (typeof record?.id === 'string' && /^[a-zA-Z0-9-]+$/.test(record.id)
      && Number.isFinite(record.acceptedAt) && age >= 0 && age < MAX_AGE_MS) return record.id
  } catch { /* Invalid record or storage blocked. */ }
  try { localStorage.removeItem(STORAGE_KEY) } catch { /* Storage blocked. */ }
  return null
}

export function forgetJob(id: string): void {
  // Another tab may have started a different transcription.
  try {
    if (trackedJobId() === id) localStorage.removeItem(STORAGE_KEY)
  } catch { /* Storage blocked. */ }
}

/** Keep the reselect prompt on reload in this tab only, without polling a finished job. */
export function rememberNotice(job?: AudioScoreJob): void {
  try {
    if (!job) sessionStorage.removeItem(NOTICE_KEY)
    else sessionStorage.setItem(NOTICE_KEY, JSON.stringify({
      id: job.id, title: job.title, status: job.status, stage: job.stage, error: job.error,
    }))
  } catch { /* The notice can still be shown in memory. */ }
}

export function readNotice(): AudioScoreJob | null {
  try {
    const notice = JSON.parse(sessionStorage.getItem(NOTICE_KEY) ?? 'null')
    if (notice?.status === 'failed' || notice?.status === 'cancelled') return notice
  } catch { /* No saved notice. */ }
  return null
}
