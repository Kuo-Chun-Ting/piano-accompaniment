import { useI18n } from 'vue-i18n'
import { AUDIO_SCORE_PHASES, audioScorePhase, audioScoreStageKey, MAX_AUDIO_SECONDS, MAX_AUDIO_UPLOAD_BYTES } from '~/shared/audio-transcription/job'
import { isMissingJobError } from '~/shared/audio-transcription/jobErrors'
import type { ClipSelection } from '~/shared/clip/selection'
import { ScoreError } from '~/shared/score-library/scoreError'

export type RollIntake = ReturnType<typeof useRollIntake>
type IntakeOptions = {
  /** The sheet of paper is in front of the user. */
  shown: () => boolean
  /** `watched` is false when the user went on to something else. */
  finished: (id: string, watched: boolean) => void
}

/** Everything between choosing a sound and its finished score. It keeps running while the sheet is put away. */
export function useRollIntake(library: ReturnType<typeof useScoreLibrary>, { shown, finished }: IntakeOptions) {
  const { t } = useI18n()
  const work = useAudioScoreWorkspace(library, finish)
  const { file, previewFile, job, error, busy, starting, uploading, reconnecting, cancelling, checking, peerUpload, followingPeer } = work
  const clip = shallowRef<ClipSelection>()
  /** The video is loading, or the screen is down. */
  const clipping = ref(false)
  const recording = ref(false)
  const link = ref('')
  const savingId = ref<string>()
  const waitSeconds = ref(0)

  const limits = { seconds: MAX_AUDIO_SECONDS, size: MAX_AUDIO_UPLOAD_BYTES / 1_000_000 }
  const finishedJob = computed(() => job.value?.status === 'succeeded' && job.value.result ? { ...job.value, result: job.value.result } : undefined)
  const saving = computed(() => Boolean(savingId.value && savingId.value === job.value?.id))
  const locked = computed(() => busy.value || reconnecting.value || saving.value)
  const fileLocked = computed(() => locked.value || Boolean(finishedJob.value))
  const choosing = computed(() => !previewFile.value && !job.value && !locked.value)
  /** Another tab is transcribing while this one holds its own sound. */
  const waitingForPeer = computed(() => followingPeer.value && Boolean(previewFile.value) && locked.value && !reconnecting.value)
  const needsFile = computed(() => Boolean(job.value && !file.value && !locked.value && !finishedJob.value))
  const stage = computed(() => uploading.value ? 'uploading' : peerUpload.value?.stage ?? job.value?.stage ?? '')
  const waking = computed(() => starting.value || peerUpload.value?.stage === 'starting')
  /** Index of the running step, or undefined while there is no real progress to show. */
  const phase = computed(() => locked.value && !waking.value && !waitingForPeer.value ? audioScorePhase(stage.value) : undefined)
  const title = computed(() => peerUpload.value?.fileName || job.value?.title || (followingPeer.value ? '' : file.value?.name) || '')
  const statusText = computed(() => {
    if (waking.value) return t('stages.starting')
    if (saving.value) return t('common.saving')
    if (cancelling.value) return t('stages.cancelling')
    return t('stages.' +(reconnecting.value ? 'lost' : audioScoreStageKey(stage.value)))
  })
  /** The job as the shelf shows it, including one that needs attention. */
  const transcription = computed(() => {
    const unsaved = Boolean(finishedJob.value && error.value)
    const uploadFailed = Boolean(file.value && !job.value && error.value)
    if (!locked.value && job.value?.status !== 'failed' && !unsaved && !uploadFailed) return
    return { title: title.value, label: locked.value ? statusText.value : t('transcription.failed') }
  })

  watch(file, () => { clip.value = undefined }, { flush: 'sync' })
  watch(finishedJob, value => { if (value) void saveFinished() })
  watch(starting, (waiting, _, onCleanup) => {
    waitSeconds.value = 0
    if (!waiting) return
    const startedAt = performance.now()
    const timer = setInterval(() => { waitSeconds.value = Math.floor((performance.now() - startedAt) / 1000) }, 1000)
    onCleanup(() => clearInterval(timer))
  })

  function finish(savedId?: string): void {
    if (savedId) finished(savedId, shown() && !previewFile.value && !clipping.value)
  }

  async function saveFinished(): Promise<void> {
    const done = finishedJob.value
    if (!done || saving.value) return
    error.value = ''
    savingId.value = done.id
    try {
      await library.createFromJob(done)
      work.complete(done.id)
    } catch (cause) {
      if (job.value?.id !== done.id) return
      if (isMissingJobError(cause)) return work.handleMissingJob(done.id)
      error.value = cause instanceof ScoreError ? cause.code : 'saveBrowser'
    } finally {
      if (savingId.value === done.id) savingId.value = undefined
    }
  }

  async function chooseFile(value: File | undefined): Promise<void> {
    if (!value || fileLocked.value || recording.value) return
    clipping.value = false
    await work.selectFile(value)
  }

  function openClip(): void {
    if (fileLocked.value || checking.value) return
    error.value = ''
    clipping.value = true
  }

  async function acceptClip(value: File, selection: ClipSelection): Promise<void> {
    await work.selectFile(value)
    if (file.value === value) clip.value = selection
    clipping.value = false
  }

  /** A failed job, or a sound that can still be used, waits for the user. A bare message does not. */
  function clearMessage(): void {
    if (choosing.value) error.value = ''
  }

  return {
    ...work, clip, clipping, recording, link, waitSeconds, limits, finishedJob, saving, locked, fileLocked, choosing,
    waitingForPeer, needsFile, phase, statusText, transcription, phases: AUDIO_SCORE_PHASES,
    saveFinished, chooseFile, openClip, acceptClip, clearMessage,
  }
}
