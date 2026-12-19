import type { AudioScoreJob } from './job'

const NOTICE_KEY = 'audio-score-ended'
const STORAGE_KEY = 'audio-score-job'
// 30 minutes for processing and up to 60 minutes for retrieval.
const MAX_AGE_MS = 90 * 60_000

export interface PendingUpload {
  attempt: string
  fileName: string
  stage: 'starting' | 'uploading'
}

export type Tracking = PendingUpload | { id: string, acceptedAt: number }
type Send = (uploading: () => void, accept: (id: string) => boolean) => Promise<void>

function writeTracking(value: Tracking | null): boolean {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    else localStorage.removeItem(STORAGE_KEY)
    return true
  } catch { return false }
}

export function readTracking(): Tracking | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const record = JSON.parse(raw)
    if (typeof record?.attempt === 'string' && typeof record.fileName === 'string'
      && (record.stage === 'starting' || record.stage === 'uploading')) return record
    const age = Date.now() - record?.acceptedAt
    if (typeof record?.id === 'string' && /^[a-zA-Z0-9-]+$/.test(record.id)
      && Number.isFinite(record.acceptedAt) && age >= 0 && age < MAX_AGE_MS) return record
  } catch { /* Invalid record or storage blocked. */ }
  writeTracking(null)
  return null
}

export function forgetJob(id: string): void {
  const current = readTracking()
  if (current && 'id' in current && current.id === id) writeTracking(null)
}

function clearAttempt(attempt: string): void {
  const current = readTracking()
  if (current && 'attempt' in current && current.attempt === attempt) writeTracking(null)
}

// The lock covers readiness and the POST only. Losing tabs must never queue a second upload.
export async function submitTracked(fileName: string, send: Send): Promise<boolean> {
  if (!navigator.locks) return sendUpload(fileName, send, false)
  let entered = false
  try {
    return await navigator.locks.request(STORAGE_KEY, { ifAvailable: true }, lock => {
      entered = true
      return lock ? sendUpload(fileName, send, true) : false
    })
  } catch (cause) {
    // A browser may expose Web Locks but deny access. Never retry a started POST.
    if (entered) throw cause
    return sendUpload(fileName, send, false)
  }
}

async function sendUpload(fileName: string, send: Send, locked: boolean): Promise<boolean> {
  const current = readTracking()
  if (current && 'id' in current) return false
  const attempt = locked ? crypto.randomUUID() : undefined
  if (attempt) writeTracking({ attempt, fileName, stage: 'starting' })
  try {
    await send(
      () => { if (attempt) writeTracking({ attempt, fileName, stage: 'uploading' }) },
      id => writeTracking({ id, acceptedAt: Date.now() }),
    )
    return true
  } finally {
    if (attempt) clearAttempt(attempt)
  }
}

export function subscribeTracking(changed: () => void): () => void {
  let watching: string | undefined
  let stopped = false
  function sync(): void {
    if (stopped) return
    changed()
    watchPendingUpload()
  }
  function watchPendingUpload(): void {
    const current = readTracking()
    if (!current || !('attempt' in current) || watching === current.attempt || !navigator.locks) return
    watching = current.attempt
    // A closed tab releases its lock even when it never got to clear its pending upload.
    void navigator.locks.request(STORAGE_KEY, () => {
      if (stopped) return
      clearAttempt(current.attempt)
      watching = undefined
      changed()
    }).catch(() => { watching = undefined })
  }
  function onStorage(event: StorageEvent): void {
    if (event.key === STORAGE_KEY || event.key === null) sync()
  }
  function onVisibility(): void {
    if (document.visibilityState === 'visible') sync()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener('pageshow', sync)
  document.addEventListener('visibilitychange', onVisibility)
  watchPendingUpload()
  return () => {
    stopped = true
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('pageshow', sync)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

/** Keep the reselect prompt on reload in this tab only, without polling a finished job. */
export function rememberNotice(job?: AudioScoreJob): void {
  try {
    if (!job) sessionStorage.removeItem(NOTICE_KEY)
    else sessionStorage.setItem(NOTICE_KEY, JSON.stringify({
      id: job.id, title: job.title, status: job.status, stage: job.stage, errorCode: job.errorCode,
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
