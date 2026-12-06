<script setup lang="ts">
import ProductIcon from './ProductIcon.vue'
import StudioSurface from './StudioSurface.vue'
import { AUDIO_SCORE_PHASES, audioScorePhase, audioScoreStageLabel } from '~/shared/audio-transcription/job'
const emit = defineEmits<{ busy: [value: boolean]; result: [value: boolean] }>()
const { file, job, error, busy, uploading, reconnecting, cancelling, selectFile, start, cancel, reset, reconnect } = useAudioScoreWorkspace()
const dragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const filename = computed(() => file.value?.name || (job.value?.title ? `${job.value.title}.wav` : ''))
const filenameParts = computed(() => {
  const characters = Array.from(filename.value)
  return { start: characters.slice(0, -8).join(''), tail: characters.slice(-8).join('') }
})
const result = computed(() => job.value?.status === 'succeeded' ? job.value.result : undefined)
const locked = computed(() => busy.value || reconnecting.value)
const needsFile = computed(() => Boolean(job.value && !file.value && !locked.value && !result.value))
const stage = computed(() => uploading.value ? 'uploading' : job.value?.stage ?? '')
const phase = computed(() => audioScorePhase(stage.value))
const advancing = computed(() => locked.value && !cancelling.value && !reconnecting.value)
const statusText = computed(() => cancelling.value ? 'Cancelling…' : reconnecting.value ? 'Connection lost' : audioScoreStageLabel(stage.value))
watch(busy, value => emit('busy', value), { immediate: true })
watch(result, value => emit('result', Boolean(value)), { immediate: true })

function onFile(event: Event): void {
  selectFile((event.target as HTMLInputElement).files?.[0])
  ;(event.target as HTMLInputElement).value = ''
}
function onDrop(event: DragEvent): void {
  dragging.value = false
  if (event.dataTransfer?.files.length !== 1) return
  selectFile(event.dataTransfer.files[0])
}
function onDragLeave(event: DragEvent): void {
  const zone = event.currentTarget as HTMLElement
  if (event.relatedTarget instanceof Node && zone.contains(event.relatedTarget)) return
  dragging.value = false
}
</script>

<template>
  <section class="audio-workspace" :class="{ 'has-result': result }" aria-label="Audio transcription">
    <template v-if="result">
      <AudioScoreResult :key="job?.id" class="audio-score-panel" :data="result" :job-id="job?.id" :lyrics-revision="job?.lyricsRevision">
        <template #navigation="{ disabled }">
          <button class="back" :disabled="disabled" @click="reset"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>New Upload</button>
        </template>
      </AudioScoreResult>
      <footer class="audio-credit">
        <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">Salamander Grand Piano · Alexander Holm · CC BY 3.0</a>
      </footer>
    </template>
    <StudioSurface v-else class="audio-import import-panel" :class="{ 'drag-active': dragging }">
      <div class="drop-zone" :class="{ dragging, selected: filename, disabled: locked }"
        @dragover.prevent="dragging = !locked" @dragleave="onDragLeave" @drop.prevent="onDrop">
        <div class="file-row">
          <label class="file-picker" :class="{ 'file-info': filename }" :title="filename ? 'Choose another WAV file' : undefined">
            <ProductIcon class="note-icon" />
            <span v-if="filename" class="filename" :title="filename" :aria-label="filename"><span class="filename-start">{{ filenameParts.start }}</span><span class="filename-tail">{{ filenameParts.tail }}</span></span>
            <span v-else class="picker-caption"><span>Choose a WAV file</span><span id="audio-file-limit" class="file-limit">Max 100 MB</span></span>
            <input ref="fileInput" aria-label="Audio file" :aria-describedby="!filename ? 'audio-file-limit' : undefined" type="file" accept=".wav,audio/wav" :disabled="locked" @change="onFile">
          </label>
          <button v-if="filename && !locked" class="remove-file" aria-label="Remove file" title="Remove file" @click="reset"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8m0-8-8 8" /></svg></button>
          <span v-else-if="filename" class="remove-placeholder" aria-hidden="true" />
        </div>
        <AudioFilePreview v-if="file" :file="file" :disabled="false" />
      </div>
      <footer class="import-footer">
        <div class="progress-slot">
          <ol v-if="locked" class="phase-progress" :class="{ advancing }" aria-label="Transcription stages">
            <li v-for="(label, index) in AUDIO_SCORE_PHASES" :key="label"
              :class="{ complete: index < phase, current: index === phase }"
              :aria-label="label" :aria-current="index === phase ? 'step' : undefined" />
          </ol>
        </div>
        <div class="actions">
          <template v-if="locked">
            <p role="status" aria-live="polite" class="stage">{{ statusText }}</p>
            <button v-if="reconnecting && !cancelling" class="secondary" @click="reconnect">Reconnect</button>
            <button v-if="!uploading" class="secondary" :disabled="cancelling" @click="cancel">Cancel</button>
          </template>
          <button v-else-if="needsFile" class="primary" data-test="start-transcription" @click="fileInput?.click()">Choose file again</button>
          <button v-else class="primary" :disabled="!file" data-test="start-transcription" @click="start">{{ job?.status === 'failed' ? 'Retry' : 'Transcribe' }}</button>
        </div>
        <p v-if="needsFile" class="file-notice">Select the WAV file again to continue.</p>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
      </footer>
    </StudioSurface>
  </section>
</template>

<style scoped>
.audio-workspace { min-width: 0; }
.audio-import { width: 360px; max-width: 100%; margin: clamp(48px, 15vh, 160px) auto 0; }
.import-panel { transition: box-shadow .15s; }
.import-panel.drag-active { box-shadow: 0 0 0 3px #63636866, 0 10px 32px #20283a0d; }
.drop-zone { padding: 24px 24px 20px; border-radius: 20px 20px 0 0; }
.import-footer { padding: 0 24px 20px; border-top: 1px solid #ffffff80; }
.progress-slot { height: 18px; display: flex; align-items: center; }
.file-row { display: flex; align-items: center; min-width: 0; gap: 8px; }
.file-picker { position: relative; display: flex; align-items: center; justify-content: center; min-width: 0; flex: 1; gap: 16px; min-height: 70px; border-radius: 8px; cursor: pointer; }
.selected .file-picker { min-height: 44px; justify-content: flex-start; }
.file-picker:hover { color: #636368; }
.disabled .file-picker { color: #1d1d1f; }
.note-icon { width: 32px; height: 40px; flex-shrink: 0; }
.picker-caption { display: flex; flex-direction: column; gap: 5px; font-size: 15px; }
.file-limit { color: #737378; font-size: 12px; }
.filename { display: flex; min-width: 0; font-size: 15px; white-space: nowrap; }
.filename-start { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.filename-tail { flex-shrink: 0; }
button { position: relative; font: inherit; font-size: 14px; padding: 10px 18px; border-radius: 9px; border: 1px solid #d7d7db; background: #fff; color: #1d1d1f; cursor: pointer; }
input[type="file"] { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
.remove-file { flex-shrink: 0; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #737378; display: grid; place-items: center; }
.remove-placeholder { flex-shrink: 0; width: 32px; }
.remove-file svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.remove-file:hover { background: #f0f0f2; color: #1d1d1f; }
label:has(input:focus-visible), button:focus-visible { outline: 2px solid #636368; outline-offset: 3px; }
.actions { display: flex; justify-content: center; align-items: center; gap: 8px; min-height: 42px; }
.secondary { border: 1px solid #00000012; background: #ffffff66; padding: 7px 10px; border-radius: 16px; color: #3a3a3c; font-size: 12px; flex-shrink: 0; }
.secondary:not(:disabled):hover { background: #ffffffc2; }
.secondary:disabled { opacity: .5; }
.primary { width: 216px; max-width: 100%; min-height: 42px; border-radius: 21px; background: linear-gradient(#3d3d40, #252527); border-color: #252527; color: white; box-shadow: inset 0 1px 0 #ffffff24, 0 2px 4px #0000001a; }
.primary:not(:disabled):hover { background: #353537; }
.primary:not(:disabled):active { transform: translateY(1px); }
.primary:disabled { background: #00000007; border-color: #00000005; color: #77777c; box-shadow: none; }
button:disabled, input:disabled, .disabled .file-picker { cursor: default; }
.stage { color: #515156; font-size: 13px; line-height: 1.4; margin: 0 auto 0 0; }
.phase-progress { display: flex; width: 100%; gap: 5px; list-style: none; padding: 0; margin: 0; }
.phase-progress li { flex: 1; height: 3px; border-radius: 2px; background: #00000016; }
.phase-progress .complete { background: #1d1d1f; }
.phase-progress .current { background: #737378; }
.phase-progress.advancing .current { animation: pulse 1.8s ease-in-out infinite; }
.file-notice { color: #636368; font-size: 12px; line-height: 1.5; text-align: center; margin: 12px 0 0; }
.error { color: #b42318; line-height: 1.5; font-size: 13px; margin: 12px 0 0; }
.back { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px 0 8px; background: #ffffffb3; border-color: #dedee2; }
.back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.back:disabled { opacity: .45; cursor: default; }
.back:not(:disabled):hover { background: #fff; }
.has-result { height: calc(100dvh - 104px); min-height: 360px; display: flex; flex-direction: column; }
.audio-score-panel { flex: 1; min-height: 0; overflow: hidden; }
.audio-credit { text-align: right; font-size: 10px; margin-top: 10px; }
.audio-credit a { color: #86868b; text-decoration: none; }
@keyframes pulse { 50% { opacity: .4; } }
@media (prefers-reduced-motion: reduce) { .phase-progress.advancing .current { animation: none; } .import-panel { transition: none; } }
@media (pointer: coarse) { .remove-file { width: 44px; height: 44px; } .remove-placeholder { width: 44px; } .secondary { min-height: 44px; } .actions { min-height: 44px; } .primary { min-height: 44px; } }
</style>
