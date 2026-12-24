<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { RollIntake } from '~/composables/useRollIntake'
import { formatElapsedTime } from '~/shared/ui/elapsedTime'
import RollSound from './RollSound.vue'

/** The chosen sound, and everything that happens to it until the score is finished. */
const props = defineProps<{
  intake: RollIntake
  loading: boolean
  linkError: string
  /** The steps of the work are holes in the cloth, or frames of light on it. */
  light: boolean
}>()
const emit = defineEmits<{ download: [file: File], choose: [], reselect: [], sound: [] }>()
const { t } = useI18n()
const {
  file, previewFile, job, error, starting, uploading, reconnecting, cancelling, checking, peerUpload,
  clip, waitSeconds, limits, finishedJob, saving, locked, fileLocked, waitingForPeer, needsFile, phase, phases, statusText, transcription,
} = props.intake
const filename = computed(() => previewFile.value?.name || peerUpload.value?.fileName || (job.value?.title ? job.value.title + '.wav' : ''))
const failed = computed(() => job.value?.status === 'failed')
</script>

<template>
  <div class="sound">
    <h1 :title="filename">{{ filename }}</h1>
    <RollSound v-if="previewFile" :file="previewFile" :disabled="loading" @sound="emit('sound')" />
    <div v-if="!fileLocked || (clip && file)" class="tools">
      <button v-if="clip && file" type="button" :aria-description="t('clip.download')" @click="emit('download', file)">{{ t('roll.download') }}</button>
      <button v-if="clip && !fileLocked" type="button" data-test="reselect" :aria-description="t('clip.reselect')" :disabled="checking || loading" @click="emit('reselect')">{{ t('roll.reselect') }}</button>
      <button v-if="!fileLocked" type="button" :aria-description="t('transcription.remove')" @click="intake.reset()">{{ t('roll.remove') }}</button>
    </div>
    <p v-if="loading" role="status">{{ t('clip.loading') }}</p>
    <p v-if="linkError" role="alert" class="error">{{ t('clip.' + linkError) }}</p>
    <ol v-if="phase !== undefined" :class="{ moving: !cancelling && !reconnecting, light }" :aria-label="t('transcription.phases')">
      <li v-for="(name, index) in phases" :key="name" :class="{ done: index < phase, now: index === phase }"
        :aria-label="t('stages.' + name)" :aria-current="index === phase ? 'step' : undefined" />
    </ol>
    <p v-if="error" role="alert" class="error">{{ t('errors.' + error, limits) }}</p>
    <div class="next">
      <template v-if="waitingForPeer">
        <p role="status">{{ transcription?.title }} · {{ statusText }}</p>
        <button class="primary" type="button" disabled data-test="start">{{ t('roll.create') }}</button>
      </template>
      <template v-else-if="locked">
        <p role="status">{{ statusText }}<span v-if="starting && waitSeconds" role="timer" :aria-label="t('transcription.waitTime')"> {{ formatElapsedTime(waitSeconds) }}</span></p>
        <button v-if="reconnecting && !cancelling" type="button" @click="intake.reconnect()">{{ t('transcription.reconnect') }}</button>
        <button v-if="!peerUpload && !uploading && !saving" type="button" :disabled="cancelling" @click="intake.cancel()">{{ t('common.cancel') }}</button>
      </template>
      <button v-else-if="finishedJob" class="primary" type="button" data-test="retry-save" @click="intake.saveFinished()">{{ t('common.retry') }}</button>
      <button v-else-if="needsFile" class="primary" type="button" data-test="start" @click="emit('choose')">{{ t('transcription.reselect') }}</button>
      <button v-else class="primary" type="button" data-test="start" :disabled="!file || checking || loading" @click="intake.start()">{{ t(failed ? 'common.retry' : 'roll.create') }}</button>
    </div>
    <p v-if="starting && waitSeconds" class="hint">{{ t('roll.wake') }}</p>
    <p v-if="needsFile" class="hint">{{ t('transcription.reselectHint') }}</p>
  </div>
</template>

<style scoped>
.sound { display: grid; width: min(100%, 720px); grid-template-columns: auto auto minmax(0, 1fr); align-items: center; gap: 20px 16px; }
.sound > * { order: 4; grid-column: 1 / -1; }
.sound > h1 { overflow: hidden; margin: 0; order: 0; font-size: 23px; text-overflow: ellipsis; white-space: nowrap; }
.sound > .tools { display: flex; order: 2; flex-wrap: wrap; gap: 14px; }
.roll-sound + .tools { grid-column: 3; justify-content: flex-end; }
.next { display: flex; min-height: 60px; margin-top: 10px; align-items: center; gap: 16px; }
.next p { flex: 1; font-size: 16px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.next p span { margin-left: .4em; }
.hint { color: #59422d; font-size: 13px; }

/* One hole is cut for each step that has begun. The lamp behind the cloth shines through. */
ol { display: flex; margin: 6px 0 0; padding: 0; justify-content: space-between; list-style: none; }
li { position: relative; width: 48px; height: 48px; background: url('~/assets/roll/model/eyelet-mark.webp') 0 0 / 100% 100%; }
li:not(:last-child)::after { content: ''; position: absolute; top: 23px; left: 44px; width: calc((min(100vw - 96px, 720px) - 240px) / 4 + 8px); height: 2px; background: repeating-linear-gradient(90deg, #6b4526 0 6px, #0000 6px 10px); opacity: .55; }
.done, .now { background-image: url('~/assets/roll/model/eyelet-lit.webp'); }
.now::before, .done::before { content: ''; position: absolute; inset: -10px; border-radius: 50%; background: radial-gradient(#ffe6b8 10%, #ffcf8f99 24%, #ffbf7333 48%, #0000 68%); }
.moving .now::before { animation: breathe 2.4s ease-in-out infinite; }
@keyframes breathe { 50% { opacity: .35; } }

/* In the dark room each step is one more frame of light on the sheet. */
.light li { width: 62px; height: 46px; border-radius: 5px; background: #fff6; box-shadow: inset 0 0 0 1px #6b45264d; }
.light li::after { display: none; }
.light .done, .light .now { background: #fff3d6; box-shadow: 0 0 18px 4px #ffe3a8a6, inset 0 0 12px #ffd488; }
.light .now::before, .light .done::before { display: none; }
.light.moving .now { animation: breathe 2.4s ease-in-out infinite; }
@media (max-width: 620px) {
  .light li { width: 46px; height: 34px; }
  .roll-sound + .tools { grid-column: 1 / -1; justify-content: flex-start; }
}
@media (prefers-reduced-motion: reduce) { .moving .now, .moving .now::before { animation: none; } }
</style>
