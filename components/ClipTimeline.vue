<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { formatElapsedTime as time } from '~/shared/ui/elapsedTime'
import { clipAt, horizontalStep, moveClip, resizeClip, type ClipRange } from '~/shared/clip/selection'
import { MAX_AUDIO_SECONDS } from '~/shared/audio-transcription/job'

const props = defineProps<{ range: ClipRange; duration: number; disabled: boolean; position: number; playing: boolean }>()
const emit = defineEmits<{
  scrub: [seconds: number]
  finishScrub: [range?: ClipRange, resume?: boolean]
  change: [range: ClipRange]
  seek: [seconds: number, resume?: boolean]
  relocate: [range: ClipRange, resume: boolean]
}>()
const { t, locale } = useI18n()
const sides = ['start', 'end'] as const
type Side = keyof ClipRange
type Target = Side | 'move' | 'head' | 'jump' | 'relocate'
const DRAG_THRESHOLD_PX = 4
const track = ref<HTMLElement>()
const width = ref(0)
// A resize while typing must not put the last confirmed time back in the field.
const typed = reactive<Partial<Record<Side, string>>>({})
const drag = shallowRef<{
  id: number; target: Target; x: number; initial: number; resume: boolean; previous?: HTMLElement
}>()
const trim = shallowRef<{ side: Side | 'move'; delta: number }>()
const draft = computed(() => trim.value && shift(trim.value.side, trim.value.delta))
const destination = ref<number>()
const hint = ref<number>()
const selected = computed(() => draft.value ?? props.range)
const boundary = computed(() => draft.value && (trim.value?.side === 'end' ? draft.value.end : draft.value.start))
const head = computed(() => boundary.value ?? destination.value ?? props.position)
watch(boundary, seconds => {
  if (seconds !== undefined) emit('scrub', seconds)
}, { flush: 'sync' })
const length = computed(() => selected.value.end - selected.value.start)
const percent = (value: number) => 100 * value / props.duration + '%'
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
/** How much of the clip has been recorded. The timeline is only locked while recording. */
const recorded = computed(() => clamp(100 * (props.position - props.range.start) / length.value, 0, 100) + '%')
const pixels = (n: number) => width.value * n / props.duration
const compact = computed(() => pixels(length.value) < 76)
const center = computed(() => clamp(pixels((selected.value.start + selected.value.end) / 2), 46, width.value - 46))

function labelLeft(side: Side): string {
  if (compact.value) return center.value + (side === 'start' ? -31 : 31) + 'px'
  return clamp(pixels(selected.value[side]), 14, width.value - 14) + 'px'
}

let observer: ResizeObserver
onMounted(() => {
  window.addEventListener('blur', abandonDrag)
  document.addEventListener('visibilitychange', onVisibilityChange)
  observer = new ResizeObserver(([entry]) => { if (entry) width.value = entry.contentRect.width })
  observer.observe(track.value!)
})
onBeforeUnmount(() => {
  observer.disconnect()
  window.removeEventListener('blur', abandonDrag)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

function abandonDrag(): void {
  if (!drag.value) return
  if (draft.value) emit('finishScrub')
  else if (props.playing) emit('seek', props.position, false)
  clearDrag()
}

function onVisibilityChange(): void {
  if (document.hidden) abandonDrag()
}

function at(event: PointerEvent): number {
  const box = track.value!.getBoundingClientRect()
  return (event.clientX - box.left) * props.duration / box.width
}

function begin(event: PointerEvent, target: Target): void {
  if (!track.value || props.disabled || !event.isPrimary || event.button !== 0 || drag.value) return
  event.preventDefault()
  const previous = document.activeElement instanceof HTMLElement && track.value.contains(document.activeElement)
    ? document.activeElement : undefined
  track.value.focus({ preventScroll: true })
  const initial = target === 'jump' ? at(event) : props.position
  drag.value = { id: event.pointerId, target, x: event.clientX, initial, resume: props.playing, previous }
  track.value.setPointerCapture(event.pointerId)
  move(event)
}

function shift(target: Side | 'move', delta: number): ClipRange {
  return target === 'move' ? moveClip(props.range, delta, props.duration)
    : resizeClip(props.range, target, props.range[target] + delta, props.duration)
}

function hover(event: PointerEvent): void {
  if (event.target === track.value) hint.value = clamp(Math.round(at(event)), 0, props.duration - 1)
  else if ((event.target as Element).classList.contains('selected')) hint.value = clamp(at(event), props.range.start, props.range.end)
  else hint.value = undefined
}

// Only the draft moves until pointerup. Clamp against the same anchor on every move.
function move(event: PointerEvent): void {
  if (props.disabled) return
  if (!drag.value) return hover(event)
  if (drag.value.id !== event.pointerId) return
  const { x, initial, target } = drag.value
  const distance = event.clientX - x
  const delta = distance * props.duration / track.value!.getBoundingClientRect().width
  hint.value = undefined
  if (target === 'relocate') hint.value = clamp(Math.round(at(event)), 0, props.duration - 1)
  else if (target === 'head') {
    destination.value = clamp(initial + delta, props.range.start, props.range.end)
    hint.value = destination.value
  } else {
    // Clicks must not interrupt playback. Once dragging, keep the same anchor even if we drag back.
    const side = target === 'jump' ? 'move' : target
    if (!draft.value) {
      if (Math.abs(distance) < DRAG_THRESHOLD_PX) return
      drag.value = { ...drag.value, target: side, resume: props.playing }
    }
    trim.value = { side, delta }
  }
}

function clearDrag(): void {
  const id = drag.value?.id
  drag.value = undefined
  if (id !== undefined && track.value?.hasPointerCapture(id)) track.value.releasePointerCapture(id)
  hint.value = destination.value = undefined
  trim.value = undefined
}
watch(() => props.disabled, clearDrag)

function cancelDrag(): void {
  if (draft.value) emit('finishScrub', undefined, drag.value?.resume)
  const previous = drag.value?.previous
  clearDrag()
  previous?.focus({ preventScroll: true })
}

function focusTarget(target: Target): void {
  if (target === 'relocate') return
  const selector = target === 'move' ? 'button.move'
    : target === 'jump' || target === 'head' ? '.playhead' : `[data-side=${target}]`
  track.value?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
}

function finish(event: PointerEvent): void {
  if (drag.value?.id !== event.pointerId) return
  if (props.disabled) return clearDrag()
  if (event.type !== 'pointerup') return cancelDrag()
  move(event)
  const { target, resume, initial } = drag.value
  const next = draft.value
  const seconds = destination.value
  clearDrag()
  focusTarget(target)
  if (next) emit('finishScrub', next)
  else if (target === 'jump') emit('seek', initial, resume)
  else if (seconds !== undefined) emit('seek', seconds, resume)
  else if (target === 'relocate') {
    const box = track.value!.getBoundingClientRect()
    if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) {
      emit('relocate', clipAt(Math.round(at(event)), props.duration, length.value), resume)
    }
  }
}

function escape(event: KeyboardEvent): void {
  if (!drag.value) return
  event.preventDefault()
  event.stopPropagation()
  cancelDrag()
}

function adjust(event: KeyboardEvent, target: Side | 'move'): void {
  if (props.disabled || drag.value || event.altKey || event.ctrlKey || event.metaKey) return
  const step = horizontalStep(event)
  if (!step) return
  event.preventDefault()
  event.stopPropagation()
  emit('change', shift(target, step))
}

function edit(event: Event, side: Side): void {
  const input = event.target as HTMLInputElement
  delete typed[side]
  // Mobile decimal keyboards provide a point or comma but no colon.
  const match = /^(?:(\d+)[:.,]([0-5]\d)|(\d+))$/.exec(input.value.trim())
  const value = match ? Number(match[3] ?? Number(match[1]) * 60 + Number(match[2])) : NaN
  input.value = time(props.range[side])
  if (!Number.isFinite(value) || props.disabled) return
  if (side === 'start' && value >= props.range.end) {
    const remaining = Math.max(1, props.duration - value)
    emit('relocate', clipAt(value, props.duration, Math.min(length.value, remaining)), props.playing)
  } else {
    emit('change', resizeClip(props.range, side, value, props.duration))
  }
}
</script>

<template>
  <div v-memo="[selected.start, selected.end, width, disabled, locale, typed.start, typed.end]" class="clip-times">
    <input v-for="side in sides" :key="side" :data-time="side" :aria-label="t('clip.' + side)"
      :style="{ left: labelLeft(side) }" :disabled="disabled" :value="typed[side] ?? time(selected[side])" inputmode="decimal"
      @input="typed[side] = ($event.target as HTMLInputElement).value" @blur="delete typed[side]"
      @focus="($event.target as HTMLInputElement).select()" @change="edit($event, side)"
      @keydown.enter.prevent="track?.focus({ preventScroll: true })">
    <span v-if="compact" aria-hidden="true" :style="{ left: center + 'px' }">–</span>
  </div>
  <div ref="track" tabindex="-1" class="timeline" :data-drag="drag?.target" :inert="disabled" :style="disabled ? { '--recorded': recorded } : undefined"
    @keydown.esc="escape" @pointerdown.self="begin($event, 'relocate')" @pointerleave="hint = undefined"
    @pointermove="move" @pointerup="finish" @lostpointercapture="finish" @pointercancel="finish">
    <div class="selected" :style="{ left: percent(selected.start), width: percent(length) }" @pointerdown.self="begin($event, 'jump')">
      <button type="button" class="move" :aria-label="t('clip.move')" @pointerdown="begin($event, 'move')" @keydown="adjust($event, 'move')" />
      <span class="move lower" @pointerdown="begin($event, 'move')" />
      <button v-for="side in sides" :key="side" type="button" role="slider" :data-side="side"
        :aria-label="t('clip.' + side)" :aria-valuenow="selected[side]" :aria-valuetext="time(selected[side])"
        :aria-valuemin="side === 'start' ? Math.max(0, selected.end - MAX_AUDIO_SECONDS) : selected.start + 1"
        :aria-valuemax="side === 'start' ? selected.end - 1 : Math.min(duration, selected.start + MAX_AUDIO_SECONDS)"
        @pointerdown="begin($event, side)" @keydown="adjust($event, side)" />
    </div>
    <button type="button" class="playhead" role="slider" :style="{ left: percent(head) }"
      :aria-label="t('clip.position')" :aria-valuenow="Number(head.toFixed(2))" :aria-valuetext="time(head)"
      :aria-valuemin="selected.start" :aria-valuemax="selected.end" @pointerdown="begin($event, 'head')" />
    <span v-if="hint !== undefined" class="hint" aria-hidden="true" :style="{ left: percent(hint) }">{{ time(hint) }}</span>
  </div>
  <slot :head="head" :length="length" :dragging="!!drag" />
</template>

<style scoped>
.clip-times, .timeline { position: relative; margin-inline: 12px; font-variant-numeric: tabular-nums; }
.clip-times { display: flex; align-items: center; margin-block: 16px 8px; height: 28px; font-size: 13px; color: var(--label-2); }
input, .clip-times span, .hint { position: absolute; transform: translateX(-50%); }
input, button { border: none; background: transparent; padding: 0; font: inherit; }
input { font-variant-numeric: tabular-nums; text-align: center; font-weight: 550; width: 52px; height: 28px; border-radius: 8px; color: var(--label); }
input:enabled:is(:hover,:focus) { background: var(--fill); }
input:disabled { color: var(--label-2); }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.timeline { outline: none; --rail: light-dark(#2276d5,#5daeff); --held: light-dark(#0855a9,#90caff); height: 38px; background: light-dark(#f0f1f4,#363639); border-radius: 5px; user-select: none; touch-action: none; cursor: crosshair; }
.timeline::before { content: ''; position: absolute; inset: 50% 0 auto; height: 1px; background: var(--label-3); opacity: .28; }
.selected { position: absolute; inset-block: 0; background: var(--accent-tint); border-block: 2px solid var(--rail); cursor: grab; }
.move { position: absolute; inset-inline: 0; top: -7px; height: 13px; z-index: 2; cursor: grab; }
.move.lower { top: auto; bottom: -7px; }
[data-side] { position: absolute; width: 12px; inset-block: -2px; z-index: 3; cursor: ew-resize; background: var(--rail); }
[data-side]::after { content: ''; display: block; margin: auto; width: 2px; height: 15px; background: light-dark(white,#152b44); border-radius: 2px; }
[data-side=start] { right: 100%; border-radius: 6px 0 0 6px; }
[data-side=end] { left: 100%; border-radius: 0 6px 6px 0; }
.playhead { position: absolute; inset-block: 6px; width: 10px; transform: translateX(-50%); cursor: grab; z-index: 1; }
.playhead::after { content: ''; position: absolute; inset: -12px 0; width: 2px; border-radius: 2px; background: var(--label); box-shadow: 0 0 0 1px var(--card); margin: auto; pointer-events: none; }
.timeline:not([data-drag]) .playhead:is(:hover,:focus)::after, [data-drag=head] .playhead::after { width: 3px; }
.timeline:not([data-drag]) [data-side]:hover, [data-drag=start] [data-side=start], [data-drag=end] [data-side=end] { background: var(--held); box-shadow: 0 0 0 3px var(--accent-tint); }
.timeline:not([data-drag]) .selected:has(.move:hover), [data-drag=move] .selected { --rail: var(--held); box-shadow: 0 0 0 1px var(--held); }
.move:focus { outline: none; }
.selected:has(.move:focus) { --rail: var(--held); outline: 2px solid var(--held); }
[data-side]:focus { background: var(--held); outline: 2px solid var(--held); outline-offset: 2px; }
[data-drag=move], [data-drag=head] { cursor: grabbing; }
[data-drag=start], [data-drag=end] { cursor: ew-resize; }
.timeline[inert] { --rail: var(--label-3); }
[inert] .selected { background: var(--fill); }
[inert] [data-side] { width: 3px; }
[inert] [data-side]::after { display: none; }
[inert] .playhead::after { background: var(--danger); }
.hint { top: calc(100% + 7px); border-radius: 6px; padding: 3px 6px; background: var(--label); color: var(--card); font-size: 11px; pointer-events: none; z-index: 4; }
.hint::before { content: ''; position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); border: 4px solid transparent; border-bottom-color: var(--label); }
</style>
