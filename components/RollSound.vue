<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { readFilePeaks } from '~/shared/roll/waveform'
import { formatElapsedTime } from '~/shared/ui/elapsedTime'
import type { ErrorCode } from '~/shared/ui/language'
import PlaybackIcon from './PlaybackIcon.vue'
import RollWave from './RollWave.vue'

const props = defineProps<{ file: File, disabled: boolean }>()
const emit = defineEmits<{ sound: [] }>()
const { t } = useI18n()
/** One stroke for every three pixels, so the strokes stay apart on a phone too. */
const SLICES = Math.round(Math.min(720, window.innerWidth - 74) / 3)
const STEP_SECONDS = 5
const audio = ref<HTMLAudioElement>()
const src = ref('')
const peaks = shallowRef<number[]>([])
const elapsed = ref(0)
const duration = ref(0)
const playing = ref(false)
const error = ref<ErrorCode | ''>('')
const played = computed(() => duration.value ? elapsed.value / duration.value : 0)

watch(() => props.file, async (file, _, onCleanup) => {
  release()
  src.value = URL.createObjectURL(file)
  let current = true
  onCleanup(() => { current = false })
  // Playback still works when the picture cannot be drawn.
  const found = await readFilePeaks(file, SLICES).catch(() => [])
  // A quiet recording fills the strip like a loud one.
  const loudest = Math.max(...found) || 1
  if (current) peaks.value = found.map(peak => peak / loudest)
}, { immediate: true })
watch(() => props.disabled, disabled => { if (disabled) audio.value?.pause() })
onBeforeUnmount(release)

function release(): void {
  audio.value?.pause()
  if (src.value) URL.revokeObjectURL(src.value)
  peaks.value = []
  elapsed.value = duration.value = 0
  playing.value = false
  error.value = ''
}

function sync(): void {
  const media = audio.value
  if (!media) return
  elapsed.value = media.currentTime
  duration.value = Number.isFinite(media.duration) ? media.duration : 0
}

let frame = 0
watch(playing, active => {
  cancelAnimationFrame(frame)
  const follow = (): void => { sync(); frame = requestAnimationFrame(follow) }
  if (active) follow()
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

async function toggle(): Promise<void> {
  const media = audio.value
  if (!media || props.disabled) return
  if (playing.value) return media.pause()
  error.value = ''
  emit('sound')
  try {
    await media.play()
  } catch (cause) {
    // Pausing before the sound starts also rejects, which is not a failure.
    if (!(cause instanceof DOMException && cause.name === 'AbortError')) error.value = 'preview'
  }
}

function moveTo(seconds: number): void {
  if (!audio.value || !duration.value || props.disabled) return
  audio.value.currentTime = Math.min(duration.value, Math.max(0, seconds))
  sync()
}
function drag(event: PointerEvent): void {
  const track = event.currentTarget as HTMLElement
  if (event.type === 'pointerdown') track.setPointerCapture(event.pointerId)
  else if (!event.buttons) return
  const box = track.getBoundingClientRect()
  moveTo((event.clientX - box.left) / box.width * duration.value)
}
function step(event: KeyboardEvent): void {
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (!direction) return
  event.preventDefault()
  moveTo(elapsed.value + direction * STEP_SECONDS)
}
function fail(): void {
  playing.value = false
  duration.value = 0
  error.value = 'unsupported'
}
</script>

<template>
  <section class="roll-sound" :aria-label="t('playback.preview')">
    <audio ref="audio" :src="src" preload="metadata" @loadedmetadata="sync" @durationchange="sync" @seeked="sync"
      @play="playing = true" @pause="playing = false" @ended="playing = false" @error="fail" />
    <button type="button" class="play" :disabled="disabled || !duration" :aria-label="t(playing ? 'playback.pause' : 'playback.play')" @click="toggle">
      <PlaybackIcon :playing="playing" />
    </button>
    <div class="track" role="slider" tabindex="0" :aria-label="t('playback.progress')" aria-valuemin="0" :aria-valuemax="Math.round(duration)" :aria-valuenow="Math.round(elapsed)"
      :aria-valuetext="t('playback.position', { elapsed: formatElapsedTime(elapsed), total: formatElapsedTime(duration) })"
      @pointerdown="drag" @pointermove="drag" @keydown="step">
      <RollWave v-if="peaks.length" :peaks="peaks" :played="played" />
      <i :style="{ left: played * 100 + '%' }" />
    </div>
    <time>{{ formatElapsedTime(elapsed) }} / {{ formatElapsedTime(duration) }}</time>
    <p v-if="error" role="alert">{{ t('errors.' + error) }}</p>
  </section>
</template>

<style scoped>
/* Its parts take their places in the page around it: the wave on a line of its own, the button and the time beside the other tools. */
.roll-sound { display: contents; }
.track, p { grid-column: 1 / -1; }
.track { order: 1; }
.play, time { order: 2; }
p { order: 3; }
/* The wave is printed on the cloth, so nothing but ink is drawn. */
.track { position: relative; height: clamp(96px, 24vh, 200px); margin-top: 14px; color: #3d2614; cursor: pointer; touch-action: none; }
.track i { position: absolute; top: -20px; width: 18px; height: 78px; margin-left: -9px; background: url('~/assets/roll/model/pin.webp') 0 0 / 18px 78px; pointer-events: none; }
.track :deep(.played) { stroke: #9a3d12; }
.play { display: grid; width: 54px; height: 54px; padding: 0; place-items: center; border: 0; border-radius: 50%; background: url('~/assets/roll/model/button-horn.webp') 50% / 66px 66px no-repeat; color: #ffeed4; cursor: pointer; }
.play:disabled { opacity: .5; cursor: default; }
.play:active { filter: brightness(.9); transform: translateY(1px) scale(.985); }
.play svg { width: 24px; height: 24px; }
.play:focus-visible, .track:focus-visible { outline: 2px solid #8a3a10; outline-offset: 3px; }
time { color: #4d3722; font-size: 15px; font-variant-numeric: tabular-nums; }
p { margin: 0; color: var(--danger); font-size: 14px; }
</style>
