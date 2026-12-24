<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { formatElapsedTime as time } from '~/shared/ui/elapsedTime'
import { canRecordClip } from '~/shared/clip/access'
import { createPlayer, type ClipPlayer } from '~/shared/clip/player'
import { recordClip } from '~/shared/clip/record'
import { clipAt, horizontalStep, parseVideo, type ClipRange, type ClipSelection } from '~/shared/clip/selection'
import PlaybackIcon from './PlaybackIcon.vue'
import ClipTimeline from './ClipTimeline.vue'
import RollScale from './RollScale.vue'

const props = defineProps<{
  previous?: ClipSelection; disabled: boolean; initialLink?: string
  /** The link is asked for elsewhere, and this only shows a video that plays. */
  cinema?: boolean
}>()
const emit = defineEmits<{
  back: []; done: [file: File, selection: ClipSelection]; recording: [busy: boolean]
  ready: []; failed: [code: string]; change: []; sound: []
}>()
const { t } = useI18n()
const link = ref(props.previous ? 'https://youtu.be/' + props.previous.videoId : props.initialLink ?? '')
const container = ref<HTMLElement>()
const field = ref<HTMLInputElement>()
const host = ref<HTMLElement>()
const videoId = ref<string>()
const duration = ref(0)
const range = shallowRef<ClipRange>({ start: 0, end: 0 })
const recordingPosition = ref<number>()
const error = ref('')
const player = shallowRef<ClipPlayer>()
const { position, previewing, pause, scrub, finishScrub, framePending, listen, seek, change, updatePreview, resetPreview } =
  useClipPreview(player, range, error)
const recording = ref(false)
/** Everything but recording works in every browser, so this is only said once recording is asked for. */
const unrecordable = ref(false)
const volumeHint = ref<number>()
let volumeTimer: ReturnType<typeof setTimeout> | undefined
const ready = ref(false)
let loading: AbortController | undefined
let take: AbortController | undefined
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  if (props.previous) void load(props.previous.videoId, props.previous)
  else if (props.initialLink) loadLink()
  else field.value?.focus()
})
onBeforeUnmount(release)

watch(previewing, on => { if (on) emit('sound') })
watch(ready, on => { if (on) emit('ready') })

const playLabel = computed(() => t(previewing.value ? 'playback.pause' : 'playback.play'))

function relocate(next: ClipRange, resume: boolean): void {
  range.value = next
  seek(next.start, resume)
}

function focusPlayback(): void {
  const target = container.value?.querySelector<HTMLButtonElement>('.clip-listen') ?? container.value
  target?.focus({ preventScroll: true })
}

function returnToStart(resume: boolean): void {
  if (!resume && document.activeElement === container.value?.querySelector('.clip-stop')) focusPlayback()
  seek(range.value.start, resume)
}

function clearVolumeHint(): void {
  clearTimeout(volumeTimer)
  volumeHint.value = undefined
}

function adjustVolume(delta: number): void {
  const current = player.value
  if (!current || framePending.value) return
  // The iframe may not have reported the last change yet during key repeat.
  const level = Math.max(0, Math.min(100, (volumeHint.value ?? current.volume) + delta))
  current.volume = level
  volumeHint.value = level
  clearTimeout(volumeTimer)
  volumeTimer = setTimeout(clearVolumeHint, 1200)
}

function handleSpace(event: KeyboardEvent): void {
  if (event.key !== ' ' || recording.value || event.defaultPrevented || event.isComposing) return
  if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
  const target = event.target
  // Timeline handles use button elements for focus, but have no click action.
  if (target instanceof Element && !target.closest('.timeline') &&
      target.closest('button, input, textarea, select, [contenteditable], a[href], [role="button"]')) return
  event.preventDefault()
  if (!event.repeat && !container.value?.querySelector('[data-drag]')) listen()
}

function shortcut(event: KeyboardEvent): void {
  if (recording.value || !duration.value || event.metaKey || event.altKey || event.ctrlKey) return
  if (container.value?.querySelector('[data-drag]')) return
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault()
    return adjustVolume(event.key === 'ArrowUp' ? 5 : -5)
  }
  if (event.target instanceof HTMLInputElement) return
  const step = horizontalStep(event)
  if (event.key !== 'Home' && !step) return
  event.preventDefault()
  if (event.key === 'Home') returnToStart(previewing.value)
  else seek(position.value + step)
}

function cancel(): void {
  take?.abort()
  take = undefined
  recording.value = false
  emit('recording', false)
  recordingPosition.value = undefined
  pause()
}

function release(): void {
  window.removeEventListener('keydown', handleSpace)
  clearVolumeHint()
  clearInterval(timer)
  loading?.abort()
  if (recording.value) cancel()
  player.value?.destroy()
  player.value = undefined
  host.value?.replaceChildren()
  videoId.value = undefined
  duration.value = 0
  ready.value = false
  range.value = { start: 0, end: 0 }
  resetPreview()
}

function reset(message = ''): void {
  release()
  if (props.cinema && message) return emit('failed', message)
  error.value = message
  void nextTick(() => field.value?.focus())
}

function loadLink(): void {
  const video = parseVideo(link.value.trim())
  if (!video) { error.value = 'invalid'; return }
  void load(video)
}

function updateDuration(seconds: number, previous?: ClipSelection): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return
  if (!duration.value) {
    if (!player.value?.valid || seconds < 1) return reset('unsupported')
    duration.value = Math.floor(seconds)
    range.value = previous && previous.range.end <= duration.value ? previous.range : clipAt(0, duration.value)
    position.value = range.value.start
    return
  }
  // First playback can replace a rounded-up cue duration with fractional metadata.
  if (seconds < 1 || seconds >= duration.value || seconds <= duration.value - 1) return
  duration.value = Math.floor(seconds)
  const { start, end } = range.value
  if (end <= duration.value) return
  range.value = clipAt(start, duration.value, end - start)
  if (position.value === start) seek(range.value.start)
  else if (position.value > duration.value) seek(duration.value)
}

async function load(video: string, previous?: ClipSelection): Promise<void> {
  reset()
  const controller = new AbortController()
  loading = controller
  videoId.value = video
  await nextTick()
  if (controller.signal.aborted || !host.value) return
  const failed = () => {
    if (controller.signal.aborted) return
    if (!player.value || !duration.value) return reset('unavailable')
    cancel()
    error.value = 'unavailable'
  }
  function update(event?: ClipPlayer['state']): void {
    const current = player.value
    if (!current || recording.value || controller.signal.aborted) return
    updateDuration(current.duration, previous)
    updatePreview(event)
    if ((event === 'playing' || event === 'paused') && document.activeElement instanceof HTMLIFrameElement &&
        host.value?.contains(document.activeElement)) focusPlayback()
  }
  try {
    const current = await createPlayer(host.value, video, controller.signal, failed, update)
    if (controller.signal.aborted) return current.destroy()
    if (previous) current.volume = previous.volume
    player.value = current
    ready.value = true
    window.addEventListener('keydown', handleSpace)
    timer = setInterval(update, 40)
    update()
    container.value?.focus({ preventScroll: true })
  } catch { failed() }
}

async function record(): Promise<void> {
  if (!player.value || !videoId.value || !duration.value || framePending.value || recording.value || props.disabled) return
  if (!canRecordClip()) return refuse()
  recordingPosition.value = undefined
  pause()
  error.value = ''
  const selection = { videoId: videoId.value, range: range.value, volume: volumeHint.value ?? player.value.volume }
  clearVolumeHint()
  const controller = new AbortController()
  take = controller
  recording.value = true
  emit('sound')
  emit('recording', true)
  try {
    const file = await recordClip(player.value, selection.range, {
      signal: controller.signal,
      progress: elapsed => { if (!controller.signal.aborted) recordingPosition.value = selection.range.start + elapsed },
    })
    if (!controller.signal.aborted) emit('done', file, selection)
  } catch (cause) {
    if (controller.signal.aborted) return
    const message = cause instanceof Error ? cause.message : ''
    if (cause instanceof DOMException && cause.name === 'NotAllowedError') error.value = 'share'
    else if (cause instanceof DOMException && cause.name === 'InvalidStateError' && recordingPosition.value === undefined) error.value = 'focus'
    else error.value = ['share', 'silent', 'source', 'incomplete', 'sync'].includes(message) ? message : 'interrupted'
  } finally {
    if (take === controller) cancel()
  }
}

/** The video, the range and the position stay as they are. */
async function refuse(): Promise<void> {
  unrecordable.value = true
  await nextTick()
  const notice = container.value?.querySelector<HTMLElement>('.clip-notice')
  notice?.querySelector('button')?.focus({ preventScroll: true })
  notice?.scrollIntoView({ block: 'nearest' })
}
async function dismissNotice(): Promise<void> {
  unrecordable.value = false
  await nextTick()
  container.value?.querySelector<HTMLElement>('.clip-record')?.focus({ preventScroll: true })
}

function back(): void {
  if (unrecordable.value) return void dismissNotice()
  if (recording.value) cancel()
  else emit('back')
}
</script>

<template>
  <section ref="container" tabindex="-1" class="clip-editor" :class="{ selecting: videoId }" @keydown="shortcut" :aria-label="t('clip.title')" @keydown.esc.stop.prevent="back">
    <header>
      <button v-if="!recording && (!cinema || previous)" type="button" class="clip-back" @click="back">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>{{ t('common.back') }}
      </button>
      <h2 :class="{ unseen: cinema || recording }">{{ t(recording ? 'clip.recording' : videoId ? 'clip.select' : 'clip.title') }}</h2>
      <button v-if="videoId && !recording" type="button" @click="cinema ? emit('change') : reset()">{{ t('clip.change') }}</button>
    </header>
    <template v-if="!videoId">
      <form class="clip-link" novalidate @submit.prevent="loadLink">
        <input ref="field" v-model="link" type="url" :aria-label="t('clip.paste')" :placeholder="t('clip.paste')" autocomplete="off" @input="error = ''">
        <button class="primary" :disabled="!link.trim()">{{ t('clip.load') }}</button>
      </form>
    </template>
    <template v-else>
      <div class="clip-screen"><div ref="host" class="player-host" :inert="recording" /></div>
      <div class="clip-desk">
      <RollScale v-if="cinema && duration" :duration="duration" />
      <p v-if="!ready" role="status">{{ t('clip.loading') }}</p>
      <div v-else-if="!duration" class="clip-buttons">
        <button type="button" class="clip-listen" aria-keyshortcuts="Space" :aria-label="playLabel" @click="listen">
          <PlaybackIcon :playing="previewing" />
        </button>
        <span role="status">{{ t(previewing ? 'clip.loading' : 'clip.playFirst') }}</span>
      </div>
      <ClipTimeline v-else v-slot="{ length, dragging, head }" :range="range" :duration="duration" :disabled="recording" :playing="previewing"
        :position="recording ? recordingPosition ?? range.start : position"
        @scrub="scrub" @finish-scrub="finishScrub" @change="change" @seek="seek" @relocate="relocate">
        <div class="clip-buttons">
          <template v-if="recording">
            <span v-if="recordingPosition === undefined" role="status">{{ t(cinema ? 'roll.share' : 'clip.shareHint') }}</span>
            <strong v-else role="timer">{{ time(recordingPosition - range.start) }} / {{ time(length) }}</strong>
            <button type="button" class="clip-cancel" :aria-label="t('clip.cancel')" @click="cancel">{{ t(cinema ? 'common.cancel' : 'clip.cancel') }}</button>
          </template>
          <template v-else>
            <button type="button" class="clip-listen" aria-keyshortcuts="Space" :disabled="dragging" :aria-label="playLabel" @click="listen">
              <PlaybackIcon :playing="previewing" />
            </button>
            <button type="button" class="clip-stop" :disabled="dragging || (!previewing && position === range.start)"
              :aria-label="t('playback.stop')" :aria-description="t('clip.stopHint')" @click="returnToStart(false)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="currentColor" /></svg>
            </button>
            <span><time>{{ time(head) }}</time> / {{ time(duration) }}</span>
            <output>{{ volumeHint === undefined ? t('clip.seconds', { count: length }) : t('clip.volume', { level: volumeHint }) }}</output>
          </template>
          <!-- It stays down while recording. Disabling it would drop the focus, and Escape would no longer cancel. -->
          <button type="button" class="clip-record" :disabled="!recording && (disabled || dragging || framePending)" :aria-pressed="recording" :aria-disabled="recording"
            :aria-label="t('clip.record')" :aria-description="t('clip.shareHint')" @click="record">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" stroke-width="1.5" />
              <circle cx="12" cy="12" r="7.5" fill="currentColor" />
            </svg>
          </button>
        </div>
      </ClipTimeline>
      <div v-if="unrecordable" class="clip-notice" role="alertdialog" :aria-label="t('clip.record')">
        <p>{{ t('roll.recordNeeds') }}</p>
        <button type="button" :aria-label="t('common.close')" @click="dismissNotice"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6" /></svg></button>
      </div>
      </div>
    </template>
    <p v-if="error" class="clip-error" role="alert">{{ t('clip.' + error) }}</p>
  </section>
</template>

<style scoped>
.clip-editor { padding: 12px 22px 20px; outline: none; }
.selecting { padding-block: 16px 22px; }
.selecting header button { color: var(--label-2); font-weight: 400; }
.selecting header button:hover { color: var(--label); }
header { display: grid; min-height: 44px; grid-template-columns: 1fr auto 1fr; align-items: center; margin-bottom: 9px; }
h2 { grid-column: 2; font-size: 17px; margin: 0; letter-spacing: -.02em; }
/* The cloth prints every text that is not fully transparent. */
.unseen { position: absolute; overflow: hidden; width: 1px; height: 1px; clip-path: inset(50%); opacity: 0; white-space: nowrap; }
button, input { color: var(--label); font: inherit; background: var(--fill); border: none; border-radius: 22px; min-height: 44px; font-size: 15px; }
button { padding: 0 16px; cursor: pointer; font-weight: 550; }
header button { color: var(--accent); background: transparent; padding: 0; font-size: 14px; }
header button { justify-self: end; }
header .clip-back { justify-self: start; margin-left: -4px; display: flex; align-items: center; }
.clip-back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; }
.clip-link, .clip-buttons { display: flex; gap: 10px; }
.clip-link input { padding: 0 12px; flex: 1; min-width: 0; border-radius: 12px; }
.clip-link button { border-radius: 12px; }
.player-host { width: 100%; min-height: 200px; aspect-ratio: 16/9; background: var(--fill); border-radius: 12px; overflow: hidden; }
.player-host :deep(iframe) { border: none; display: block; width: 100%; height: 100%; min-height: 200px; }
.clip-buttons { margin-top: 24px; align-items: center; font-size: 13px; color: var(--label-2); font-variant-numeric: tabular-nums; }
.clip-buttons button { background: transparent; min-height: 36px; height: 36px; padding: 0; }
.clip-buttons :is(.clip-listen,.clip-record) { width: 36px; display: grid; place-items: center; }
.clip-buttons .clip-listen { background: var(--fill); margin-left: -5px; }
.clip-buttons .clip-stop { width: 32px; height: 32px; min-height: 32px; margin-left: -4px; display: grid; place-items: center; background: var(--fill); }
.clip-stop svg { width: 14px; height: 14px; }
.clip-buttons .clip-stop:disabled { color: var(--label-3); opacity: 1; }
.clip-buttons .clip-record { color: light-dark(#df2831,#ff6961); margin-right: -4px; }
.clip-listen svg { width: 20px; height: 20px; }
.clip-record svg { width: 24px; height: 24px; }
.clip-listen:enabled:hover, .clip-stop:enabled:hover, .clip-record:enabled:hover { background: var(--fill-2); }
output, .clip-cancel { margin-left: auto; }
.clip-cancel { color: var(--label-2); font-size: 14px; }
.clip-cancel:hover { color: var(--label); }
time, strong { color: var(--label); font-size: 14px; font-weight: 550; }
.clip-buttons .clip-record[aria-pressed=true] { background-color: var(--fill-2); cursor: default; }
.clip-record[aria-pressed=true] svg { animation: glow 2.4s ease-in-out infinite; }
@keyframes glow { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .clip-record[aria-pressed=true] svg { animation: none; } }
.primary { background: var(--accent-fill); color: white; }
.primary:enabled:hover { background: var(--accent-fill-hover); }
button:disabled { opacity: .5; cursor: default; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
p { text-align: center; font-size: 13px; line-height: 1.5; color: var(--label-2); margin: 12px 0 0; }
.clip-error { color: var(--danger); }
.clip-notice { display: flex; margin-top: 14px; align-items: center; gap: 12px; border-radius: 12px; background: var(--fill); }
.clip-notice p { flex: 1; margin: 0; padding: 10px 0 10px 16px; color: var(--label); font-size: 14px; text-align: left; }
.clip-notice button { display: grid; width: 44px; flex: none; padding: 0; place-items: center; background: transparent; }
.clip-notice svg { width: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
@media(max-width: 390px) { .clip-editor { padding-inline: 14px; } }
</style>
