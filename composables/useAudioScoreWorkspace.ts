import { forgetJob, readNotice, rememberJob, rememberNotice } from '~/shared/audio-transcription/trackedJob'
import { AUDIO_DURATION_ERROR, uploadWavError, WAV_HEADER_BYTES } from '~/shared/audio-transcription/uploadWav'
import { AUDIO_BUSY_MESSAGE, AUDIO_SIZE_ERROR, MAX_AUDIO_UPLOAD_BYTES, type AudioScoreJob } from '~/shared/audio-transcription/job'
import { writeScoreIdToUrl } from '~/shared/ui/scoreUrl'

const READY_TIMEOUT_MS = 210_000

export function useAudioScoreWorkspace(hasLocalScore: (id: string) => Promise<boolean>) {
  const checking = ref(false)
  let selection = 0
  const apiUrl = useAudioScoreApiUrl()
  const starting = ref(false)
  const file = shallowRef<File | null>(null)
  const job = shallowRef<AudioScoreJob | null>(null)
  const error = ref('')
  const uploading = ref(false)
  const reconnecting = ref(false)
  const cancelling = ref(false)
  const busy = computed(() => starting.value || cancelling.value || uploading.value || job.value?.status === 'running' || job.value?.status === 'uploading')
  let timer: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined
  let disposed = false

  async function selectFile(value: File | undefined): Promise<void> {
    if (busy.value || !value) return
    const current = ++selection
    checking.value = false
    if (!value.name.toLowerCase().endsWith('.wav')) {
      error.value = 'Choose a WAV file.'
      return
    }
    if (value.size === 0 || value.size > MAX_AUDIO_UPLOAD_BYTES) {
      error.value = AUDIO_SIZE_ERROR
      return
    }
    checking.value = true
    const header = await value.slice(0, WAV_HEADER_BYTES).arrayBuffer().catch(() => null)
    if (disposed || selection !== current) return
    checking.value = false
    const problem = header ? uploadWavError(new Uint8Array(header), value.size) : 'Could not read this WAV. Choose the file again.'
    if (problem) {
      error.value = problem
      return
    }
    reset()
    file.value = value
  }

  async function handleMissingJob(id: string): Promise<void> {
    const saved = await hasLocalScore(id).catch(() => false)
    if (disposed || job.value?.id !== id) return
    reconnecting.value = false
    if (saved) {
      complete()
      return
    }
    forgetJob(id)
    job.value = { ...job.value, status: 'failed' }
    error.value = 'This transcription is no longer available. Please upload the WAV again.'
  }

  async function poll(id: string): Promise<void> {
    clearTimeout(timer)
    request?.abort()
    request = new AbortController()
    const signal = request.signal
    try {
      const next = await $fetch<AudioScoreJob>(apiUrl(`/api/audio-scores/${id}`), { signal })
      if (disposed || signal.aborted) return
      job.value = next
      error.value = next.error ?? ''
      reconnecting.value = false
      if (next.status === 'running' || next.status === 'uploading') timer = setTimeout(() => void poll(id), 1000)
      else {
        cancelling.value = false
        if (next.status === 'failed' || next.status === 'cancelled') {
          forgetJob(id)
          rememberNotice(next)
        }
      }
    } catch (cause) {
      if (disposed || signal.aborted) return
      cancelling.value = false
      if ((cause as { statusCode?: number })?.statusCode === 404) {
        await handleMissingJob(id)
      } else {
        error.value = 'Connection lost. Please reconnect.'
        reconnecting.value = true
      }
    }
  }

  async function start(): Promise<void> {
    if (!file.value || checking.value || busy.value || reconnecting.value) return
    const wav = file.value
    error.value = ''
    starting.value = true
    const controller = new AbortController()
    request = controller
    const timeout = setTimeout(() => controller.abort(), READY_TIMEOUT_MS)
    try {
      const response = await $fetch<{ ready: boolean, busy?: boolean }>(apiUrl('/api/ready'), {
        signal: controller.signal, retry: false, cache: 'no-store',
      })
      if (controller.signal.aborted || response?.ready !== true) throw new Error('Service unavailable')
      if (response.busy === true) {
        error.value = AUDIO_BUSY_MESSAGE
        return
      }
    } catch {
      if (request === controller && !disposed) error.value = "Couldn't connect to the transcription service. Please try again."
      return
    } finally {
      clearTimeout(timeout)
      if (request === controller) starting.value = false
    }
    if (!disposed && request === controller) await upload(wav, controller.signal)
  }

  async function upload(wav: File, signal: AbortSignal): Promise<void> {
    uploading.value = true
    try {
      const next = await $fetch<AudioScoreJob>(apiUrl('/api/audio-scores'), {
        method: 'POST', body: wav, signal, retry: false,
        headers: { 'Content-Type': 'audio/wav', 'X-Audio-Filename': encodeURIComponent(wav.name) },
      })
      if (!next?.id) throw new Error('Missing transcription ID')
      rememberNotice()
      rememberJob(next.id)
      if (disposed) return
      job.value = next
      void poll(next.id)
    } catch (cause) {
      if (!disposed) error.value = uploadError(cause)
    } finally { uploading.value = false }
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
    clearTimeout(timer)
    request?.abort()
    const id = job.value.id
    try {
      await $fetch(apiUrl(`/api/audio-scores/${id}`), { method: 'DELETE' })
      if (!disposed) await poll(id)
    } catch (cause) {
      cancelling.value = false
      if (!disposed) {
        if ((cause as { statusCode?: number })?.statusCode === 404) return handleMissingJob(id)
        error.value = 'Could not cancel. Please retry.'
        reconnecting.value = true
      }
    }
  }

  function reset(): void {
    if (busy.value) return
    clearTimeout(timer)
    request?.abort()
    selection++
    checking.value = false
    if (job.value) forgetJob(job.value.id)
    rememberNotice()
    writeScoreIdToUrl()
    job.value = null
    file.value = null
    error.value = ''
    reconnecting.value = false
  }

  function restoreNotice(): boolean {
    const notice = readNotice()
    if (!notice) return false
    job.value = notice
    error.value = notice.error ?? ''
    return true
  }

  function restore(id: string): void {
    rememberNotice()
    job.value = { id, title: '', status: 'running', stage: 'starting' }
    void poll(id)
  }

  /** Clears the finished job once its score is saved; the URL keeps pointing at that score. */
  function complete(): void {
    if (job.value) forgetJob(job.value.id)
    job.value = null
    file.value = null
    error.value = ''
  }

  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    // Accepted jobs continue on the server and can be restored after refresh.
    request?.abort()
  })

  return { file, job, error, busy, starting, uploading, reconnecting, cancelling, selectFile, start, cancel, reset,
    checking, handleMissingJob, restore, restoreNotice, complete, reconnect: () => job.value && poll(job.value.id) }
}

function uploadError(cause: unknown): string {
  const response = cause as { statusCode?: number, data?: { data?: { code?: string } } }
  switch (response?.statusCode) {
    case 409: return AUDIO_BUSY_MESSAGE
    case 413: return AUDIO_SIZE_ERROR
    case 400: return response.data?.data?.code === 'WAV_TOO_LONG' ? AUDIO_DURATION_ERROR : 'Choose a valid WAV file and try again.'
    case 415: return 'Choose a WAV file.'
    default: return 'We couldn’t confirm your upload. Please try again later.'
  }
}
