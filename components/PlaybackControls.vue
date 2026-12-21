<script setup lang="ts">
import PlaybackIcon from './PlaybackIcon.vue'
import { useI18n } from 'vue-i18n'
import { formatDuration, formatElapsedTime } from '~/shared/ui/elapsedTime'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  status: 'idle' | 'loading' | 'paused' | 'playing'
  progress: number
  elapsedSeconds: number
  durationSeconds: number
  disabled?: boolean
  showStop?: boolean
  stopDisabled?: boolean
  tone?: 'accent' | 'neutral'
  timeLayout?: 'inline' | 'below'
}>(), { disabled: false, showStop: false, stopDisabled: false, timeLayout: 'inline' })
const emit = defineEmits<{ toggle: []; stop: []; seek: [progress: number] }>()
const label = computed(() => props.status === 'loading' ? t('playback.loading') : props.status === 'playing' ? t('playback.pause') : t('playback.play'))
const draftProgress = ref<number | null>(null)
const shownProgress = computed(() => draftProgress.value ?? props.progress)
const shownSeconds = computed(() => draftProgress.value === null ? props.elapsedSeconds : draftProgress.value * props.durationSeconds)
const duration = computed(() => formatDuration(props.durationSeconds))
const elapsed = computed(() => shownProgress.value === 1 ? duration.value : formatElapsedTime(shownSeconds.value))

function previewSeek(event: Event): void {
  const value = (event.target as HTMLInputElement).valueAsNumber
  if (Number.isFinite(value)) draftProgress.value = Math.min(1, Math.max(0, value))
}

function seek(event: Event): void {
  const progress = (event.target as HTMLInputElement).valueAsNumber
  if (Number.isFinite(progress)) emit('seek', Math.min(1, Math.max(0, progress)))
  draftProgress.value = null
}
</script>

<template>
  <div class="playback-controls" :class="{ 'times-below': timeLayout === 'below' }">
    <div class="transport" :class="{ neutral: tone === 'neutral' }">
      <button class="play" type="button" :disabled="disabled || status === 'loading'" :aria-label="label" :title="label" @click="emit('toggle')">
        <PlaybackIcon :playing="status === 'playing'" />
      </button>
      <button v-if="showStop" class="stop" type="button" :disabled="disabled || stopDisabled" :aria-label="t('playback.stop')" :title="t('playback.stop')" @click="emit('stop')"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" /></svg></button>
    </div>
    <time class="elapsed" :aria-label="t('playback.elapsed')">{{ elapsed }}</time>
    <input class="overall-progress" type="range" min="0" max="1" step="0.001" :value="shownProgress" :style="{ '--progress': `${shownProgress * 100}%` }" :disabled="disabled" :aria-label="t('playback.progress')" :aria-valuetext="t('playback.position', { elapsed, total: duration })" @input="previewSeek" @change="seek" @pointercancel="draftProgress = null" @blur="draftProgress = null">
    <time class="duration" :aria-label="t('playback.duration')">{{ duration }}</time>
  </div>
</template>

<style scoped>
.playback-controls { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; grid-template-areas: 'transport elapsed track duration'; align-items: center; gap: 10px; min-width: 0; }
.transport { grid-area: transport; display: flex; gap: 6px; }
.transport button { display: grid; width: 32px; height: 32px; place-items: center; border: 0; border-radius: 50%; padding: 0; font: inherit; cursor: pointer; transition: transform .1s, background .15s; }
.transport .play { width: 36px; height: 36px; background: var(--accent-fill); color: #fff; }
.transport:not(.neutral) .play:not(:disabled):hover { background: var(--accent-fill-hover); }
.transport svg { width: 20px; height: 20px; }
.transport .stop svg { width: 16px; height: 16px; }
.transport button:not(:disabled):active { transform: scale(.92); }
.transport .stop { align-self: center; }
.transport .stop, .neutral .play { background: var(--fill); color: var(--label); }
.transport .stop:not(:disabled):hover, .neutral .play:not(:disabled):hover { background: var(--fill-2); }
.transport button:disabled { background: var(--fill); color: var(--label-3); cursor: default; }
.transport button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.overall-progress { grid-area: track; appearance: none; width: 100%; min-width: 0; height: 20px; margin: 0; background: transparent; cursor: pointer; }
.overall-progress::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--accent) var(--progress), var(--fill-2) var(--progress)); }
.overall-progress::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px #0000004d, 0 0 0 .5px #0000001f; }
.overall-progress::-moz-range-track { height: 4px; border-radius: 2px; background: var(--fill-2); }
.overall-progress::-moz-range-progress { height: 4px; border-radius: 2px; background: var(--accent); }
.overall-progress::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px #0000004d, 0 0 0 .5px #0000001f; }
.overall-progress:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
.overall-progress:disabled { cursor: default; opacity: .5; }
time { color: var(--label-2); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.elapsed { grid-area: elapsed; }
.duration { grid-area: duration; justify-self: end; }
.times-below { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'transport track track' 'transport elapsed duration'; column-gap: 12px; row-gap: 0; }
@media (pointer: fine) { .times-below .transport:not(.neutral) .play { width: 40px; height: 40px; } }
@media (pointer: coarse) { .transport button, .transport .play { width: 44px; height: 44px; } .overall-progress { height: 28px; } }
@media (prefers-reduced-motion: reduce) { .transport button { transition: none; } .transport button:not(:disabled):active { transform: none; } }
@media (forced-colors: active) { .overall-progress { appearance: auto; } }
</style>
