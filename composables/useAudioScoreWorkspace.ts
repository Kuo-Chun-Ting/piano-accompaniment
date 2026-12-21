import { forgetJob, readNotice, readTracking, rememberNotice, submitTracked, subscribeTracking, type PendingUpload, type Tracking } from '~/shared/audio-transcription/trackedJob'
import { uploadWavError, WAV_HEADER_BYTES } from '~/shared/audio-transcription/uploadWav'
import type { ExamplePreview } from '~/shared/score-library/scoreExamples'
import type { ErrorCode } from '~/shared/ui/language'
import { isJobActive, MAX_AUDIO_UPLOAD_BYTES, type AudioScoreJob } from '~/shared/audio-transcription/job'
import { isMissingJobError, getUploadErrorCode } from '~/shared/audio-transcription/jobErrors'
import { writeScoreIdToUrl } from '~/shared/ui/scoreUrl'

const READY_TIMEOUT_MS = 210_000

export function useAudioScoreWorkspace(
  library: ReturnType<typeof useScoreLibrary>,
  onFinished: (savedId?: string) => void,
) {
  const peerUpload = shallowRef<PendingUpload | null>(null)
  const followingPeer = ref(false)
  let hasSharedTracking = false
  let stopTracking: (() => void) | undefined
  let refreshVersion = 0
  const checking = ref(false)
  let selection = 0
  const apiUrl = useAudioScoreApiUrl()
  const starting = ref(false)
  // Both sources own the preview while following a peer. Only a local file can be uploaded.
  const file = shallowRef<File | null>(null)
  const example = shallowRef<ExamplePreview>()
  const previewFile = computed(() => example.value?.file ?? file.value)
  const job = shallowRef<Omit<AudioScoreJob, 'errorCode'> | null>(null)
  const error = ref<ErrorCode | ''>('')
  const uploading = ref(false)
  const reconnecting = ref(false)
  const cancelling = ref(false)
  const busy = computed(() => Boolean(peerUpload.value) || starting.value || uploading.value
    || cancelling.value || isJobActive(job.value))
  let timer: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined
  let disposed = false

  async function selectFile(value: File | undefined): Promise<void> {
    // A recording can finish while another tab is uploading. Keep it as a local preview.
    if ((busy.value && !followingPeer.value) || !value) return
    const current = ++selection
    checking.value = false
    if (!value.name.toLowerCase().endsWith('.wav')) {
      error.value = 'wav'
      return
    }
    if (value.size === 0 || value.size > MAX_AUDIO_UPLOAD_BYTES) {
      error.value = 'size'
      return
    }
    checking.value = true
    const header = await value.slice(0, WAV_HEADER_BYTES).arrayBuffer().catch(() => null)
    if (disposed || selection !== current) return
    checking.value = false
    const problem = header ? uploadWavError(new Uint8Array(header), value.size) : 'unreadable'
    if (problem) {
      error.value = problem === 'INVALID_WAV' ? 'invalid' : problem
      return
    }
    if (!followingPeer.value) reset()
    file.value = value
  }

  function connect(): boolean {
    if (disposed || !library.persistent.value) return false
    syncTracking()
    stopTracking = subscribeTracking(refreshTracking)
    return Boolean(job.value || peerUpload.value)
  }

  async function refreshTracking(): Promise<void> {
    const version = ++refreshVersion
    await library.refresh()
    if (!disposed && version === refreshVersion) syncTracking()
  }

  function syncTracking(): void {
    if (starting.value || uploading.value) return
    const tracking = readTracking()
    const currentId = job.value?.id
    if (currentId && hasSharedTracking && hasSavedScore(currentId)) complete(currentId)
    if (!tracking) return handleTrackingEnded()
    if ('id' in tracking && tracking.id === currentId) return

    if (job.value && (hasSharedTracking || busy.value)) dismissJob()
    followTracking(tracking)
  }

  function handleTrackingEnded(): void {
    if (!peerUpload.value && !hasSharedTracking) return
    // Another tab may have seen the failure first. The uploader still needs the reason for Retry.
    if (!followingPeer.value && job.value?.status === 'running') {
      hasSharedTracking = false
      void poll(job.value.id)
      return
    }
    dismissJob()
  }

  function followTracking(tracking: Tracking): void {
    rememberNotice()
    error.value = ''
    job.value = null
    followingPeer.value = true
    peerUpload.value = 'attempt' in tracking ? tracking : null
    if ('attempt' in tracking) return

    const { id } = tracking
    if (hasSavedScore(id)) {
      forgetJob(id)
      followingPeer.value = false
      return
    }
    hasSharedTracking = true
    job.value = { id, title: '', status: 'running', stage: 'starting' }
    void poll(id)
  }

  function hasSavedScore(id: string): boolean {
    return library.scores.value.some(score => score.id === id)
  }

  async function handleMissingJob(id: string): Promise<void> {
    await library.refresh().catch(() => {})
    if (disposed || job.value?.id !== id) return
    cancelling.value = reconnecting.value = false
    if (hasSavedScore(id)) return complete(id)
    finishFailure({ ...job.value, status: 'failed', errorCode: 'JOB_MISSING' })
  }

  function setJob({ errorCode, ...current }: AudioScoreJob): void {
    job.value = current
    error.value = errorCode ?? ''
  }

  function finishFailure(next: AudioScoreJob): void {
    forgetJob(next.id)
    hasSharedTracking = false
    if (followingPeer.value && previewFile.value) return dismissJob()
    followingPeer.value = false
    setJob(next)
    rememberNotice(next)
  }

  function poll(id: string): Promise<void> {
    return requestJobUpdate(
      id,
      signal => $fetch<AudioScoreJob>(apiUrl(`/api/audio-scores/${id}`), { signal }),
      'reconnect',
    )
  }

  async function cancel(): Promise<void> {
    if (starting.value) {
      request?.abort()
      request = undefined
      starting.value = false
      return
    }
    if (!job.value || cancelling.value) return
    cancelling.value = true
    const { id } = job.value
    await requestJobUpdate(
      id,
      signal => $fetch<AudioScoreJob>(apiUrl(`/api/audio-scores/${id}/cancel`), { method: 'POST', signal }),
      'cancel',
    )
  }

  async function requestJobUpdate(
    id: string,
    send: (signal: AbortSignal) => Promise<AudioScoreJob>,
    failureCode: ErrorCode,
  ): Promise<void> {
    clearTimeout(timer)
    request?.abort()
    request = new AbortController()
    const signal = request.signal
    try {
      const next = await send(signal)
      if (!disposed && !signal.aborted) applyJobUpdate(next)
    } catch (cause) {
      if (disposed || signal.aborted) return
      cancelling.value = false
      if (isMissingJobError(cause)) return handleMissingJob(id)
      error.value = failureCode
      reconnecting.value = true
    }
  }

  function applyJobUpdate(next: AudioScoreJob): void {
    const active = isJobActive(next)
    reconnecting.value = false
    if (!active) cancelling.value = false
    if (next.status === 'failed' || next.status === 'cancelled') return finishFailure(next)
    setJob(next)
    if (active) timer = setTimeout(() => void poll(next.id), 1000)
  }

  async function start(): Promise<void> {
    if (!file.value || checking.value || busy.value || reconnecting.value) return
    const wav = file.value
    rememberNotice()
    job.value = null
    error.value = ''
    starting.value = true
    const controller = new AbortController()
    request = controller
    const send = async (markUploading: () => void, accept: (id: string) => boolean): Promise<void> => {
      if (request !== controller || disposed) return
      if (!await ready(controller) || disposed || request !== controller) return
      markUploading()
      await upload(wav, controller.signal, accept)
    }
    if (!library.persistent.value) return send(() => {}, () => false)
    const submitted = await submitTracked(wav.name, send)
    if (!submitted && request === controller && !disposed) {
      starting.value = false
      await refreshTracking()
    }
  }

  async function ready(controller: AbortController): Promise<boolean> {
    const timeout = setTimeout(() => controller.abort(), READY_TIMEOUT_MS)
    try {
      const response = await $fetch<{ ready: boolean, busy?: boolean }>(apiUrl('/api/ready'), {
        signal: controller.signal, retry: false, cache: 'no-store',
      })
      if (controller.signal.aborted || response?.ready !== true) throw new Error('Service unavailable')
      if (response.busy === true) {
        error.value = 'busy'
        return false
      }
      return true
    } catch {
      if (request === controller && !disposed) error.value = 'service'
      return false
    } finally {
      clearTimeout(timeout)
      if (request === controller) starting.value = false
    }
  }

  async function upload(wav: File, signal: AbortSignal, accept: (id: string) => boolean): Promise<void> {
    uploading.value = true
    try {
      const next = await $fetch<AudioScoreJob>(apiUrl('/api/audio-scores'), {
        method: 'POST', body: wav, signal, retry: false,
        headers: { 'Content-Type': 'audio/wav', 'X-Audio-Filename': encodeURIComponent(wav.name) },
      })
      if (!next?.id) throw new Error('Missing transcription ID')
      hasSharedTracking = accept(next.id)
      followingPeer.value = false
      if (disposed) return
      setJob(next)
      void poll(next.id)
    } catch (cause) {
      if (!disposed) error.value = getUploadErrorCode(cause)
    } finally { uploading.value = false }
  }

  function dismissJob(): void {
    clearJob()
    onFinished()
  }

  function clearJob(): void {
    clearTimeout(timer)
    request?.abort()
    if (!followingPeer.value) file.value = null
    hasSharedTracking = false
    followingPeer.value = false
    cancelling.value = false
    reconnecting.value = false
    peerUpload.value = null
    job.value = null
    error.value = ''
  }

  function reset(): void {
    if (busy.value) return
    selection++
    checking.value = false
    if (job.value) forgetJob(job.value.id)
    rememberNotice()
    writeScoreIdToUrl()
    clearJob()
    file.value = null
    example.value = undefined
  }

  function restoreNotice(): boolean {
    const notice = readNotice()
    if (!notice) return false
    setJob(notice)
    return true
  }

  function complete(id: string): void {
    if (disposed || job.value?.id !== id) return
    const current = readTracking()
    const superseded = current && (!('id' in current) || current.id !== id)
    forgetJob(id)
    clearJob()
    onFinished(superseded ? undefined : id)
  }

  onBeforeUnmount(() => {
    disposed = true
    stopTracking?.()
    clearTimeout(timer)
    // Accepted jobs continue on the server and can be restored after refresh.
    request?.abort()
  })

  return { file, example, previewFile, job, error, busy, starting, uploading, reconnecting, cancelling, selectFile, start, cancel, reset,
    checking, peerUpload, followingPeer, handleMissingJob, connect, restoreNotice, complete, reconnect: () => job.value && poll(job.value.id) }
}
