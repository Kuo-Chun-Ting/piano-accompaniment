<script setup lang="ts">
import { formatElapsedTime } from '~/shared/ui/elapsedTime'

const props = withDefaults(defineProps<{
  status: 'idle' | 'loading' | 'paused' | 'playing'
  progress: number
  elapsedSeconds: number
  durationSeconds: number
  disabled?: boolean
  showStop?: boolean
  stopDisabled?: boolean
  timeLayout?: 'inline' | 'below'
}>(), { disabled: false, showStop: false, stopDisabled: false, timeLayout: 'inline' })
const emit = defineEmits<{ toggle: []; stop: []; seek: [progress: number] }>()
const label = computed(() => props.status === 'loading' ? 'Loading' : props.status === 'playing' ? 'Pause' : 'Play')
const draftProgress = ref<number | null>(null)
const shownProgress = computed(() => draftProgress.value ?? props.progress)
const shownSeconds = computed(() => draftProgress.value === null ? props.elapsedSeconds : draftProgress.value * props.durationSeconds)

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
    <div class="transport">
      <button class="play" type="button" :disabled="disabled || status === 'loading'" :aria-label="label" :title="label" @click="emit('toggle')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path v-if="status === 'playing'" d="M8 6v12M16 6v12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" />
          <path v-else d="M9 5.8a.8.8 0 0 0-1.2.7v11a.8.8 0 0 0 1.2.7l9-5.5a.8.8 0 0 0 0-1.4Z" fill="currentColor" />
        </svg>
      </button>
      <button v-if="showStop" class="stop" type="button" :disabled="disabled || stopDisabled" aria-label="Stop" title="Stop" @click="emit('stop')"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" /></svg></button>
    </div>
    <time class="elapsed" aria-label="Elapsed time">{{ formatElapsedTime(shownSeconds) }}</time>
    <input class="overall-progress" type="range" min="0" max="1" step="0.001" :value="shownProgress" :style="{ '--progress': `${shownProgress * 100}%` }" :disabled="disabled" aria-label="Playback progress" :aria-valuetext="`${formatElapsedTime(shownSeconds)} of ${formatElapsedTime(durationSeconds)}`" @input="previewSeek" @change="seek" @pointercancel="draftProgress = null" @blur="draftProgress = null">
    <time class="duration" aria-label="Duration">{{ formatElapsedTime(durationSeconds) }}</time>
  </div>
</template>

<style scoped>
.playback-controls { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; grid-template-areas: 'transport elapsed track duration'; align-items: center; gap: 10px; min-width: 0; }
.transport { grid-area: transport; display: flex; gap: 6px; }
.transport button { display: grid; width: 32px; height: 32px; place-items: center; border: 0; border-radius: 50%; padding: 0; font: inherit; font-size: .74rem; font-weight: 600; cursor: pointer; }
.transport .play { background: #1d1d1f; color: #fff; }
.transport svg { width: 20px; height: 20px; }
.transport button:not(:disabled):hover { filter: brightness(1.25); }
.transport button:not(:disabled):active { transform: scale(.94); }
.transport .stop { border: 1px solid rgba(0,0,0,.12); background: #ffffffb3; color: #4c4c50; font-size: 10px; }
.transport button:disabled { color: #aeaeb2; cursor: default; }
.transport button:focus-visible { outline: 2px solid #007aff; outline-offset: 2px; }
.overall-progress { grid-area: track; appearance: none; width: 100%; min-width: 0; height: 20px; margin: 0; background: transparent; cursor: pointer; }
.overall-progress::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, #4c4c50 var(--progress), #d5d5da var(--progress)); }
.overall-progress::-webkit-slider-thumb { appearance: none; width: 12px; height: 12px; margin-top: -4px; border: 1px solid #6e6e73; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px #00000026; }
.overall-progress::-moz-range-track { height: 4px; border-radius: 2px; background: #d5d5da; }
.overall-progress::-moz-range-progress { height: 4px; border-radius: 2px; background: #4c4c50; }
.overall-progress::-moz-range-thumb { width: 12px; height: 12px; border: 1px solid #6e6e73; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px #00000026; }
.overall-progress:focus-visible { outline: 2px solid #007aff; outline-offset: 2px; border-radius: 4px; }
.overall-progress:disabled { cursor: default; opacity: .5; }
time { color: #6e6e73; font-size: .72rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
.elapsed { grid-area: elapsed; }
.duration { grid-area: duration; justify-self: end; }
.times-below { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'transport track track' 'transport elapsed duration'; row-gap: 0; }
@media (pointer: coarse) { .transport button { width: 44px; height: 44px; } .overall-progress { height: 28px; } }
@media (forced-colors: active) { .overall-progress { appearance: auto; } }
</style>
