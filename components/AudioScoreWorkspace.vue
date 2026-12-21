<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ScoreExamples from './ScoreExamples.vue'
import ClipEditor from './ClipEditor.vue'
import { canRecordClip } from '~/shared/clip/access'
import type { ClipSelection } from '~/shared/clip/selection'
import ProductIcon from './ProductIcon.vue'
import StudioSurface from './StudioSurface.vue'
import { MAX_AUDIO_SECONDS, MAX_AUDIO_UPLOAD_BYTES, AUDIO_SCORE_PHASES, audioScorePhase, audioScoreStageKey } from '~/shared/audio-transcription/job'
import { isMissingJobError } from '~/shared/audio-transcription/jobErrors'
import { scoreErrorText } from '~/shared/ui/scoreErrorText'
import { ScoreError } from '~/shared/score-library/scoreError'
import { isExampleId, type ExamplePreview } from '~/shared/score-library/scoreExamples'
import { formatElapsedTime } from '~/shared/ui/elapsedTime'
import { readScoreIdFromUrl, writeScoreIdToUrl } from '~/shared/ui/scoreUrl'

const { t } = useI18n()
const emit = defineEmits<{ busy: [value: boolean]; result: [value: boolean] }>()
const library = useScoreLibrary()
const {
  file, example, previewFile, job, error, busy, starting, uploading, reconnecting, cancelling, selectFile, start, cancel, reset, reconnect,
  checking, peerUpload, followingPeer, handleMissingJob, connect, restoreNotice, complete,
} = useAudioScoreWorkspace(library, finishUpload)
const { scores, opened, persistent } = library
/** With the shelf shown, the upload card opens in a dialog over it; otherwise it fills the page. */
const uploadHost = ref<HTMLDialogElement | HTMLDivElement | null>(null)
const uploadOpen = ref(false)
const dragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const tryExampleButton = ref<HTMLButtonElement | null>(null)
const examplePicker = ref<'back' | ExamplePreview['slug']>()
const openingExample = ref(false)
const supportsClips = ref(false)
const clipEditor = ref(false)
const recording = ref(false)
const clip = shallowRef<ClipSelection>()
const clipSource = ref<HTMLButtonElement>()
watch(file, () => { clip.value = undefined }, { flush: 'sync' })
const hasSeparatePreview = computed(() => followingPeer.value && Boolean(previewFile.value))
const filename = computed(() => previewFile.value?.name || peerUpload.value?.fileName || (job.value?.title ? `${job.value.title}.wav` : ''))
const filenameParts = computed(() => {
  const characters = Array.from(filename.value)
  return { start: characters.slice(0, -8).join(''), tail: characters.slice(-8).join('') }
})
const finishedJob = computed(() => job.value?.status === 'succeeded' && job.value.result ? { ...job.value, result: job.value.result } : null)
/** A finished job still counts as in progress until its score and audio are stored in this browser. */
const savingId = ref<string>()
const saving = computed(() => Boolean(savingId.value && savingId.value === job.value?.id))
const { confirmation, progress, error: transferError, prepareImport, prepareExport, confirm, exportCard } = useScoreTransfers(library)
const importing = computed(() => progress.value === 'Import')
const locked = computed(() => busy.value || reconnecting.value || saving.value)
const fileLocked = computed(() => locked.value || Boolean(finishedJob.value) || importing.value || openingExample.value)
const choosingSource = computed(() => !previewFile.value && !job.value && !locked.value)
const submitLabel = computed(() => {
  if (example.value) return openingExample.value ? t('transcription.opening') : t('examples.open')
  return job.value?.status === 'failed' ? t('common.retry') : t('transcription.start')
})
const needsFile = computed(() => Boolean(job.value && !file.value && !locked.value && !finishedJob.value))
const stage = computed(() => uploading.value ? 'uploading' : peerUpload.value?.stage ?? job.value?.stage ?? '')
const phase = computed(() => audioScorePhase(stage.value))
const advancing = computed(() => locked.value && !cancelling.value && !reconnecting.value)
const waitSeconds = ref(0)
watch(starting, (waiting, _, onCleanup) => {
  waitSeconds.value = 0
  if (!waiting) return
  const startedAt = performance.now()
  const timer = setInterval(() => {
    waitSeconds.value = Math.floor((performance.now() - startedAt) / 1000)
  }, 1000)
  onCleanup(() => clearInterval(timer))
})
const limits = { seconds: MAX_AUDIO_SECONDS, size: MAX_AUDIO_UPLOAD_BYTES / 1_000_000 }
const statusText = computed(() => {
  if (starting.value || peerUpload.value?.stage === 'starting') return t('transcription.starting')
  if (saving.value) return t('common.saving')
  return cancelling.value ? t('transcription.cancelling') : reconnecting.value ? t('transcription.lost') : t('transcription.' + audioScoreStageKey(stage.value))
})
/** A job that needs attention stays on the shelf while its dialog is minimized. */
const transcription = computed(() => {
  const unsaved = Boolean(finishedJob.value && error.value)
  const uploadFailed = Boolean(file.value && !job.value && error.value)
  if (!locked.value && job.value?.status !== 'failed' && !unsaved && !uploadFailed) return undefined
  const localTitle = followingPeer.value ? '' : file.value?.name
  const title = peerUpload.value?.fileName || job.value?.title || localTitle || ''
  return { title, label: locked.value ? statusText.value : t('transcription.failed') }
})
/** The shelf shows whenever it has something on it: stored scores or a minimized job. */
const shelfBeforeEditor = ref(false)
const showShelf = computed(() => clipEditor.value ? shelfBeforeEditor.value : scores.value.length > 0 || Boolean(transcription.value && !uploadOpen.value))
const showUpload = computed(() => !showShelf.value || uploadOpen.value)
const canChooseExample = computed(() => showUpload.value && choosingSource.value && !checking.value && !progress.value && !confirmation.value)
watch(canChooseExample, allowed => {
  if (!allowed) examplePicker.value = undefined
})
/** Closing leaves the card only when there is a shelf to return to or a job to minimize. */
const closable = computed(() => showShelf.value || locked.value)
watch(() => busy.value || importing.value || recording.value, value => emit('busy', value), { immediate: true })
watch(opened, value => emit('result', Boolean(value)), { immediate: true })

function finishUpload(savedId?: string): void {
  if (previewFile.value || clipEditor.value) return
  const show = uploadOpen.value && !opened.value
  uploadOpen.value = false
  if (savedId && show) void library.open(savedId)
}

watch(finishedJob, finished => {
  if (finished) void saveFinished()
})

async function saveFinished(): Promise<void> {
  const finished = finishedJob.value
  if (!finished || saving.value) return
  error.value = ''
  savingId.value = finished.id
  try {
    await library.createFromJob(finished)
    complete(finished.id)
  } catch (cause) {
    if (job.value?.id !== finished.id) return
    if (isMissingJobError(cause)) return handleMissingJob(finished.id)
    error.value = cause instanceof ScoreError ? cause.code : 'saveBrowser'
  } finally {
    if (savingId.value === finished.id) savingId.value = undefined
  }
}

watch([uploadHost, uploadOpen], ([host, open]) => {
  if (!(host instanceof HTMLDialogElement) || host.open === open) return
  if (open) host.showModal()
  else host.close()
})

onMounted(async () => {
  supportsClips.value = canRecordClip()
  await library.refresh()
  const shown = readScoreIdFromUrl()
  const bookmarked = shown && await library.open(shown)
  if (shown && !bookmarked) writeScoreIdToUrl()
  const tracked = connect()
  // The user may have opened the editor while the shelf was loading.
  if (!bookmarked && (tracked || restoreNotice())) uploadOpen.value = true
})

function closeScore(): void {
  library.close()
}

function editClip(): void {
  if (fileLocked.value || checking.value) return
  shelfBeforeEditor.value = showShelf.value
  uploadOpen.value = true
  clipEditor.value = true
  error.value = ''
}

async function leaveClip(): Promise<void> {
  clipEditor.value = false
  await nextTick()
  clipSource.value?.focus()
}

async function acceptClip(value: File, selection: ClipSelection): Promise<void> {
  await selectFile(value)
  if (file.value === value) clip.value = selection
  clipEditor.value = false
}

function showExamples(): void {
  examplePicker.value = example.value?.slug ?? 'back'
  example.value = undefined
  error.value = ''
}

async function backToSources(): Promise<void> {
  examplePicker.value = undefined
  await nextTick()
  tryExampleButton.value?.focus()
}

function selectExample(preview: ExamplePreview): void {
  examplePicker.value = undefined
  uploadOpen.value = true
  error.value = ''
  transferError.value = undefined
  example.value = preview
}

// The preview mix stays out of the upload queue, including on retries.
async function transcribe(): Promise<void> {
  if (!example.value) return start()
  if (openingExample.value) return
  openingExample.value = true
  error.value = ''
  try {
    await library.openExample(example.value)
    uploadOpen.value = false
    example.value = undefined
  } catch (cause) {
    error.value = cause instanceof ScoreError ? cause.code : 'open'
  } finally {
    openingExample.value = false
  }
}

async function openUpload(value?: File): Promise<void> {
  if (progress.value || openingExample.value || clipEditor.value) return
  transferError.value = undefined
  if (!value && !locked.value && error.value && !clip.value) reset()
  uploadOpen.value = true
  if (!fileLocked.value && value) {
    examplePicker.value = undefined
    await selectFile(value)
  }
}

function importFile(value: File): void {
  if (!locked.value && !finishedJob.value && !clipEditor.value) void prepareImport(value)
}

async function confirmTransfer(): Promise<void> {
  const incoming = confirmation.value?.action === 'Import'
  await confirm()
  if (incoming && !transferError.value) {
    uploadOpen.value = false
    if (file.value && !job.value && !clip.value) reset()
  }
}

/** Keep completed recordings in this tab until explicitly removed, replaced or saved. */
function closeUpload(): void {
  if (importing.value || openingExample.value || recording.value || (clipEditor.value && checking.value)) return
  clipEditor.value = false
  if (!locked.value && !finishedJob.value && !clip.value) reset()
  uploadOpen.value = false
}

function onUploadCancel(event: Event): void {
  event.preventDefault()
  if (examplePicker.value) return void backToSources()
  if (clipEditor.value && !recording.value) return void leaveClip()
  closeUpload()
}

/** Only the dialog has a backdrop; the full-page card closes with × alone. */
function onUploadBackdrop(event: MouseEvent): void {
  if (event.target === uploadHost.value && uploadHost.value instanceof HTMLDialogElement) closeUpload()
}

function onFile(event: Event): void {
  const value = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (value) void openUpload(value)
}
function onDrop(event: DragEvent): void {
  dragging.value = false
  if (fileLocked.value || event.dataTransfer?.files.length !== 1) return
  const value = event.dataTransfer.files[0]!
  if (!filename.value && (value.name.toLowerCase().endsWith('.json') || value.type === 'application/json')) {
    // Score import prompts and errors belong to the shelf, behind the new-score dialog.
    if (showShelf.value) closeUpload()
    importFile(value)
  } else void openUpload(value)
}
function onDragLeave(event: DragEvent): void {
  const zone = event.currentTarget as HTMLElement
  if (event.relatedTarget instanceof Node && zone.contains(event.relatedTarget)) return
  dragging.value = false
}
</script>

<template>
  <section class="audio-workspace" :class="{ 'has-result': opened }" :aria-label="t('transcription.workspace')">
    <template v-if="opened">
      <ArrangementGrid
        :key="opened.document.id" class="audio-score-panel" :data="opened.data"
        :save-score="library.saveScore" :export-score="library.exportScore" :score-draft="opened.document.draft ?? undefined"
        :source-version="opened.source.version" :corrected-signature="opened.document.edits.keySignature"
        :transpose-offset="opened.document.view.transposeOffset"
        @draft-change="library.saveDraft" @transpose="library.saveTransposeOffset"
      >
        <template #navigation="{ disabled }">
          <button class="back glass" :disabled="disabled" @click="closeScore"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>{{ t('common.scores') }}</button>
        </template>
      </ArrangementGrid>
      <footer class="audio-credit">
        <template v-if="isExampleId(opened.document.id)">
          <a href="/examples/credits.html" target="_blank" rel="noreferrer">{{ t('examples.credits') }}</a> ·
        </template>
        <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">Salamander Grand Piano · Alexander Holm · CC BY 3.0</a>
      </footer>
    </template>
    <template v-else>
      <ScoreShelf v-if="showShelf || (!transcription && !filename)" :scores="scores" :persistent="persistent" :transcription="transcription"
        :locked="locked || Boolean(finishedJob) || clipEditor" :progress="progress" :confirmation="confirmation" :transfer-error="transferError && scoreErrorText(transferError, t)"
        @import-file="importFile" @export-library="prepareExport" @export-card="exportCard"
        @clear-error="transferError = undefined" @cancel-transfer="confirmation = undefined" @confirm-transfer="confirmTransfer"
        @open="transferError = undefined; library.open($event)" @remove="library.remove" @rename="library.rename"
        @new-score="openUpload()" @choose-file="openUpload" @show-transcription="uploadOpen = true" />
      <component :is="showShelf ? 'dialog' : 'div'" ref="uploadHost" :class="{ 'upload-dialog': showShelf, 'choosing-file': choosingSource, 'editing-clip': clipEditor }"
        :aria-label="showShelf ? t('transcription.new') : undefined" @cancel="onUploadCancel" @click="onUploadBackdrop">
        <StudioSurface v-if="showUpload" class="audio-import import-panel" :class="{ 'drag-active': dragging }">
          <ClipEditor v-if="clipEditor" :previous="clip" :disabled="fileLocked || checking"
            @recording="recording = $event" @back="leaveClip" @done="acceptClip" @dragover.prevent @drop.prevent />
          <div v-else class="drop-zone" :class="{ dragging, selected: filename, disabled: fileLocked, 'picking-example': examplePicker }"
            @dragover.prevent="dragging = !fileLocked" @dragleave="onDragLeave" @drop.prevent="onDrop">
            <ScoreExamples v-if="examplePicker" :initial-focus="examplePicker" @back="backToSources" @select="selectExample" />
            <h2 v-else-if="choosingSource">{{ t('transcription.new') }}</h2>
            <div v-if="!examplePicker" class="file-row">
              <label class="file-picker" :class="{ 'file-info': filename }" :title="filename && !example ? t('transcription.another') : undefined">
                <ProductIcon class="note-icon" />
                <span v-if="filename" class="filename" :title="filename" :aria-label="filename"><span class="filename-start">{{ filenameParts.start }}</span><span class="filename-tail">{{ filenameParts.tail }}</span></span>
                <span v-else class="picker-caption"><span>{{ t('transcription.choose') }}</span><span id="audio-file-limit" class="file-limit">{{ t('transcription.limits', limits) }}</span></span>
                <svg v-if="choosingSource" class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
                <input v-if="!example" ref="fileInput" :aria-label="t('transcription.file')" :aria-describedby="!filename ? 'audio-file-limit' : undefined" type="file" accept=".wav,audio/wav" :disabled="fileLocked" @change="onFile">
              </label>
              <button v-if="clip && file" class="remove-file clip-download" :aria-label="t('clip.download')" :title="t('clip.download')" @click="library.download(file)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3" /></svg>
              </button>
              <button v-if="filename && !fileLocked" class="remove-file" :aria-label="t('transcription.remove')" :title="t('transcription.remove')" @click="reset"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8m0-8-8 8" /></svg></button>
              <span v-else-if="filename" class="remove-placeholder" aria-hidden="true" />
            </div>
            <button v-if="supportsClips && canChooseExample && !examplePicker" ref="clipSource" type="button" class="file-picker youtube-source" @click="editClip">
              <svg class="note-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="0" y="4" width="24" height="16" rx="5" fill="#ed1e2b" /><path fill="white" d="M10 8.5v7l6-3.5z" /></svg>
              <span class="picker-caption">{{ t('clip.paste') }}<span class="file-limit">{{ t('clip.limits', limits) }}</span></span>
              <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
            </button>
            <AudioFilePreview v-if="previewFile" :file="previewFile" :disabled="openingExample" />
          </div>
          <footer v-if="!clipEditor && (!choosingSource || error)" class="import-footer">
            <button v-if="clip && !fileLocked" class="reselect-example reselect-clip" :disabled="checking" @click="editClip">{{ t('clip.reselect') }}</button>
            <button v-else-if="example && !locked" type="button" class="reselect-example" :disabled="fileLocked || checking" @click="showExamples">{{ t('examples.reselect') }}</button>
            <div v-else-if="!choosingSource" class="progress-slot">
              <ol v-if="locked && !starting && !hasSeparatePreview && peerUpload?.stage !== 'starting'" class="phase-progress" :class="{ advancing }" :aria-label="t('transcription.phases')">
                <li v-for="(label, index) in AUDIO_SCORE_PHASES" :key="label"
                  :class="{ complete: index < phase, current: index === phase }"
                  :aria-label="t('transcription.' + label)" :aria-current="index === phase ? 'step' : undefined" />
              </ol>
            </div>
            <div v-if="!choosingSource" class="actions">
              <template v-if="hasSeparatePreview && locked && !reconnecting">
                <p role="status" class="stage">{{ transcription?.title }} · {{ statusText }}</p>
                <button class="primary" disabled data-test="start-transcription">{{ submitLabel }}</button>
              </template>
              <template v-else-if="locked">
                <p role="status" aria-live="polite" class="stage">{{ statusText }}</p>
                <span v-if="starting" role="timer" :aria-label="t('transcription.waitTime')" class="wait-time">{{ formatElapsedTime(waitSeconds) }}</span>
                <button v-if="reconnecting && !cancelling" class="secondary" @click="reconnect">{{ t('transcription.reconnect') }}</button>
                <button v-if="!peerUpload && !uploading && !saving" class="secondary" :disabled="cancelling" @click="cancel">{{ t('common.cancel') }}</button>
              </template>
              <button v-else-if="finishedJob" class="primary" data-test="retry-save" @click="saveFinished">{{ t('common.retry') }}</button>
              <button v-else-if="needsFile" class="primary" data-test="start-transcription" @click="fileInput?.click()">{{ t('transcription.reselect') }}</button>
              <button v-else class="primary" :disabled="!previewFile || checking || fileLocked" data-test="start-transcription" @click="transcribe">{{ submitLabel }}</button>
            </div>
            <p v-if="starting && waitSeconds >= 1" class="wait-hint" aria-live="polite">
              <strong>{{ t('transcription.wake') }}</strong> {{ t('transcription.sleep') }}
            </p>
            <p v-if="needsFile" class="file-notice">{{ t('transcription.reselectHint') }}</p>
            <p v-if="error" role="alert" class="error">{{ t('errors.' + error, limits) }}</p>
          </footer>
          <button v-if="closable && !importing && !openingExample && !recording" class="close-upload" type="button" :aria-label="t('common.close')" :title="t('common.close')" @click="closeUpload">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8m0-8-8 8" /></svg>
          </button>
        </StudioSurface>
        <button v-if="canChooseExample && !examplePicker && !clipEditor" ref="tryExampleButton" class="try-example" type="button" @click="showExamples">{{ t('examples.try') }}</button>
      </component>
    </template>
  </section>
</template>

<style scoped>
.audio-workspace { min-width: 0; }
.audio-import { position: relative; width: 380px; max-width: 100%; margin: clamp(48px, 15vh, 160px) auto 0; }
.upload-dialog { width: 380px; max-width: calc(100% - 24px); padding: 0; border: 0; background: transparent; overflow: visible; }
.choosing-file:not(.upload-dialog) .audio-import { margin-top: clamp(14px, min(15dvh, 100dvh - 450px), 160px); }
@media (max-height: 540px) {
  .upload-dialog { margin: 60px auto auto; }
  .upload-dialog .audio-import { max-height: calc(100dvh - 72px); overflow-y: auto; }
  .upload-dialog .audio-import .close-upload { position: fixed; top: 6px; right: max(12px, 50vw - 190px); }
}
.upload-dialog::backdrop { background: light-dark(#0003, #000b); -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px); }
.upload-dialog .audio-import { margin: 0; }
.editing-clip.upload-dialog:has(.player-host), .editing-clip .audio-import:has(.player-host) { width: 524px; }
.editing-clip:not(.upload-dialog) .audio-import:has(.player-host) { margin-top: 18px; }
.editing-clip.upload-dialog .audio-import { max-height: none; overflow: visible; }
.editing-clip.upload-dialog .clip-editor { max-height: calc(100dvh - 100px); overflow-y: auto; }
.editing-clip.upload-dialog .audio-import .close-upload { position: absolute; top: -44px; right: 0; }
.close-upload { position: absolute; top: -44px; right: 0; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border-radius: 50%; background: var(--card); color: var(--label-2); }
.close-upload svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.close-upload:hover { color: var(--label); }
.audio-import.import-panel {
  border-radius: 24px;
  background: var(--card);
  box-shadow: 0 1px 2px #0000000d, 0 12px 40px #00000012;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  transition: box-shadow .15s;
}
.audio-import.import-panel.drag-active { box-shadow: 0 0 0 3px var(--accent), 0 12px 40px #00000012; }
.drop-zone { padding: 22px 22px 18px; border-radius: 24px 24px 0 0; }
.choosing-file .drop-zone { padding: 21px 14px 16px; }
.choosing-file .picking-example { padding: 0; }
.drop-zone h2 { margin: 0 10px 9px; font-size: 19px; letter-spacing: -.02em; line-height: 26px; }
.import-footer { padding: 0 22px 22px; }
.progress-slot { height: 18px; display: flex; align-items: center; }
.file-row { display: flex; align-items: center; min-width: 0; gap: 8px; }
.file-picker { position: relative; display: flex; align-items: center; min-width: 0; flex: 1; gap: 14px; min-height: 48px; border-radius: 12px; }
.file-picker:has(input:enabled) { cursor: pointer; }
.choosing-file .file-picker { min-height: 74px; padding: 8px 11px; }
@media (max-width: 350px) {
  .choosing-file .file-picker { gap: 8px; padding-inline: 6px; }
}
@media (hover: hover) {
  .choosing-file .file-picker:hover { background: var(--fill); }
  .selected .file-picker:has(input:enabled):hover .note-icon { background: var(--fill-2); }
}
.note-icon { box-sizing: border-box; width: 44px; height: 48px; flex-shrink: 0; padding: 9px 10px; border-radius: 11px; background: var(--fill); color: var(--label); transition: background .15s; }
.choosing-file .note-icon { width: 26px; height: 30px; padding: 1px; background: transparent; }
.picker-caption { display: flex; flex-direction: column; flex: 1; gap: 5px; font-size: 15px; font-weight: 550; }
.file-limit { color: var(--label-2); font-size: 13px; font-weight: 400; text-wrap: balance; }
.chevron { width: 16px; height: 16px; flex-shrink: 0; fill: none; color: var(--label-3); stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.filename { display: flex; min-width: 0; font-size: 15px; font-weight: 500; white-space: nowrap; }
.filename-start { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.filename-tail { flex-shrink: 0; }
button { position: relative; font: inherit; font-size: 15px; padding: 10px 18px; border-radius: 22px; border: 0; background: var(--fill); color: var(--label); cursor: pointer; }
.youtube-source { width: 100%; text-align: left; background: transparent; }
.clip-download { color: var(--accent); }
.try-example, .reselect-example { display: block; min-height: 44px; margin: 3px auto 0; padding: 0 18px; background: transparent; color: light-dark(#0066ce, #54aaff); font-size: 14px; font-weight: 500; }
.upload-dialog .try-example { color: light-dark(#003e85, #89caff); font-weight: 600; }
.reselect-example { margin: -10px auto 8px; }
.reselect-example:disabled { opacity: .5; }
.try-example:hover, .reselect-example:enabled:hover { text-decoration: underline; text-underline-offset: 3px; }
input[type="file"] { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
.remove-file { flex-shrink: 0; width: 28px; height: 28px; padding: 0; border-radius: 50%; background: var(--fill); color: var(--label-2); display: grid; place-items: center; }
.remove-placeholder { flex-shrink: 0; width: 28px; }
.remove-file svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.remove-file:hover { background: var(--fill-2); color: var(--label); }
label:has(input:focus-visible), button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.actions { display: flex; justify-content: center; align-items: center; gap: 8px; min-height: 44px; }
.secondary { padding: 6px 14px; border-radius: 16px; font-size: 13px; flex-shrink: 0; }
.secondary:not(:disabled):hover { background: var(--fill-2); }
.secondary:disabled { opacity: .5; }
.primary { width: 100%; min-height: 44px; border-radius: 22px; background: var(--accent-fill); color: #fff; font-weight: 600; }
.primary:not(:disabled):hover { background: var(--accent-fill-hover); }
.primary:not(:disabled):active { transform: scale(.98); }
.primary:disabled { background: var(--fill); color: var(--label-3); }
button:disabled, input:disabled, .disabled .file-picker { cursor: default; }
.stage { overflow-wrap: anywhere; color: var(--label-2); font-size: 13px; line-height: 1.4; margin: 0 auto 0 0; }
.wait-time { color: var(--label-2); font-size: 13px; font-variant-numeric: tabular-nums; }
.wait-hint { color: var(--label-2); font-size: 12px; line-height: 1.5; margin: 4px 0 0; text-wrap: pretty; }
.wait-hint strong { display: block; font-weight: 600; }
.phase-progress { display: flex; width: 100%; gap: 5px; list-style: none; padding: 0; margin: 0; }
.phase-progress li { flex: 1; height: 4px; border-radius: 2px; background: var(--fill-2); }
.phase-progress .complete { background: var(--accent); }
.phase-progress .current { background: var(--accent); opacity: .5; }
.phase-progress.advancing .current { animation: pulse 1.8s ease-in-out infinite; }
.stage + .primary { width: auto; }
.file-notice { color: var(--label-2); font-size: 12px; line-height: 1.5; text-align: center; margin: 12px 0 0; }
.error { color: var(--danger); line-height: 1.5; font-size: 13px; margin: 12px 0 0; }
.back { display: inline-flex; align-items: center; gap: 2px; min-height: 36px; padding: 0 14px 0 8px; border-radius: 18px; background: var(--glass-bg); box-shadow: inset 0 1px 0 var(--glass-highlight), inset 0 0 0 1px var(--glass-rim), 0 1px 3px #0000001a, 0 2px 8px #0000000f; color: var(--accent); font-size: 14px; }
.back svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.back:disabled { opacity: .45; cursor: default; }
.back:not(:disabled):hover { background: var(--glass-solid); }
.has-result { height: calc(100dvh - 104px); min-height: 360px; display: flex; flex-direction: column; }
.audio-score-panel { flex: 1; min-height: 0; overflow: hidden; }
.audio-credit { text-align: right; font-size: 11px; margin-top: 10px; }
.audio-credit a { color: var(--label-2); text-decoration: none; }
@keyframes pulse { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .phase-progress.advancing .current { animation: none; } .import-panel, .note-icon { transition: none; } .primary:not(:disabled):active { transform: none; } }
@media (pointer: coarse) { .close-upload { width: 44px; height: 44px; top: -52px; } .remove-file { width: 44px; height: 44px; } .remove-placeholder { width: 44px; } .secondary { min-height: 44px; } .actions { min-height: 44px; } .primary { min-height: 44px; } }
</style>
