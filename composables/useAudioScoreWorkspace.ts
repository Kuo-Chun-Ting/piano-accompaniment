import { MAX_AUDIO_UPLOAD_BYTES, type AudioScoreJob } from '~/shared/audio-transcription/job'
import { writeScoreIdToUrl } from '~/shared/ui/scoreUrl'

const STORAGE_KEY = 'audio-score-job'
const READY_TIMEOUT_MS = 210_000

export function useAudioScoreWorkspace() {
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

  function remember(id?: string): void {
    try {
      if (id) sessionStorage.setItem(STORAGE_KEY, id)
      else sessionStorage.removeItem(STORAGE_KEY)
    } catch { /* Storage may be unavailable in private browsing. */ }
  }

  function selectFile(value: File | undefined): void {
    if (busy.value || !value) return
    if (!value.name.toLowerCase().endsWith('.wav')) {
      error.value = 'Choose a WAV file.'
      return
    }
    if (value.size === 0 || value.size > MAX_AUDIO_UPLOAD_BYTES) {
      error.value = 'Choose a non-empty WAV file up to 100 MB.'
      return
    }
    reset()
    file.value = value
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
      else cancelling.value = false
    } catch (cause) {
      if (disposed || signal.aborted) return
      cancelling.value = false
      error.value = requestError(cause, 'Connection lost. Please reconnect.')
      if ((cause as { statusCode?: number })?.statusCode === 404) {
        job.value = null
        if (trackedJobId() === id) remember()
        reconnecting.value = false
      } else reconnecting.value = true
    }
  }

  async function start(): Promise<void> {
    if (!file.value || busy.value || reconnecting.value) return
    const wav = file.value
    error.value = ''
    starting.value = true
    const controller = new AbortController()
    request = controller
    const timeout = setTimeout(() => controller.abort(), READY_TIMEOUT_MS)
    try {
      const response = await $fetch<{ ready: boolean }>(apiUrl('/api/ready'), {
        signal: controller.signal, retry: false, cache: 'no-store',
      })
      if (controller.signal.aborted || response?.ready !== true) throw new Error('Service unavailable')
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
      remember(next.id)
      if (disposed) return
      job.value = next
      void poll(next.id)
    } catch (cause) {
      if (!disposed) error.value = requestError(cause, 'Upload failed. Please retry.')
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
        error.value = requestError(cause, 'Could not cancel. Please retry.')
        reconnecting.value = true
      }
    }
  }

  function reset(): void {
    if (busy.value) return
    clearTimeout(timer)
    request?.abort()
    remember()
    writeScoreIdToUrl()
    job.value = null
    file.value = null
    error.value = ''
    reconnecting.value = false
  }

  /** The upload this tab started, to resume after a refresh. */
  function trackedJobId(): string | null {
    try {
      return sessionStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  }

  function restore(id: string): void {
    job.value = { id, title: '', status: 'running', stage: 'starting' }
    void poll(id)
  }

  /** Clears the finished job once its score is saved; the URL keeps pointing at that score. */
  function complete(): void {
    remember()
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
    trackedJobId, restore, complete, reconnect: () => job.value && poll(job.value.id) }
}

function requestError(cause: unknown, fallback: string): string {
  const data = (cause as { data?: { message?: unknown } })?.data
  return typeof data?.message === 'string' ? data.message : fallback
}
