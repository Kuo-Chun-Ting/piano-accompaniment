<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ScoreEditor } from '~/composables/useScoreEditor'
import type { ScorePedalInterval } from '~/shared/arrangement/types'
import { nearestBeat, type BarLayout } from '~/shared/score-editing/layout'
import { getScoreCueX } from '~/shared/ui/scoreLayout'
import { changePedal } from '~/shared/score-editing/markings'

const { t } = useI18n()

const props = defineProps<{ editor: ScoreEditor; bars: BarLayout[]; length: number }>()
const lane = ref<HTMLElement>()
const drag = shallowRef<{
  pointerId: number
  startX: number
  edgeX: number
  index: number
  edge: keyof ScorePedalInterval
  interval: ScorePedalInterval
}>()
const from = computed(() => props.bars[0]!.index * 4)
const until = computed(() => from.value + props.bars.length * 4)
const segments = computed(() => props.editor.pedals.flatMap((original, index) => {
  const interval = index === drag.value?.index ? drag.value.interval : original
  if (interval.startBeatOffset >= until.value || interval.endBeatOffset <= from.value) return []
  const left = xAt(Math.max(interval.startBeatOffset, from.value), false)
  const right = xAt(Math.min(interval.endBeatOffset, until.value), true)
  const issue = props.editor.pedalSuggestion(index)
  const marker = issue && issue.at >= from.value && issue.at < until.value ? xAt(issue.at, false) - left : null
  return [{ index, left, right, interval, marker }]
}))

function xAt(beat: number, end: boolean): number {
  const offset = beat - from.value
  const bar = end ? Math.ceil(offset / 4) - 1 : Math.floor(offset / 4)
  return getScoreCueX(offset - bar * 4 + 1, props.bars[bar]!.positions)
}

function add(event: MouseEvent): void {
  const x = event.clientX - lane.value!.getBoundingClientRect().left
  const at = nearestBeat(props.bars, x, 2)
  props.editor.pedal(-1, { startBeatOffset: at, endBeatOffset: at + 1 })
}

function begin(event: PointerEvent, index: number, edge: keyof ScorePedalInterval): void {
  if (!event.isPrimary || event.button !== 0 || drag.value) return
  const interval = props.editor.pedals[index]!
  const edgeX = xAt(interval[edge], edge === 'endBeatOffset')
  drag.value = { pointerId: event.pointerId, startX: event.clientX, edgeX, index, edge, interval }
  lane.value!.setPointerCapture(event.pointerId)
}

function move(event: PointerEvent): void {
  const active = drag.value
  if (!active || active.pointerId !== event.pointerId) return
  const { index, edge, edgeX, startX } = active
  const original = props.editor.pedals[index]!
  const delta = event.clientX - startX
  // Use displacement from the original beat, wherever the finger landed on the handle.
  if (Math.abs(delta) < 5) {
    drag.value = { ...active, interval: original }
    return
  }
  const next = { ...original, [edge]: nearestBeat(props.bars, edgeX + delta, 2, true) }
  if (next.startBeatOffset >= next.endBeatOffset) return
  const bounded = changePedal(props.editor.pedals, index, next, props.length)
  drag.value = { ...active, interval: bounded[index]! }
}

function finish(event: PointerEvent): void {
  if (drag.value?.pointerId !== event.pointerId) return
  const { index, interval } = drag.value
  const current = props.editor.pedals[index]!
  drag.value = undefined
  // Selecting a pedal can scroll the score to make space for the panel.
  if (current.startBeatOffset === interval.startBeatOffset && current.endBeatOffset === interval.endBeatOffset) {
    props.editor.select({ kind: 'pedal', index })
  } else {
    props.editor.pedal(index, interval)
  }
}

function cancel(event: PointerEvent): void {
  if (drag.value?.pointerId === event.pointerId) drag.value = undefined
}
</script>

<template>
  <div ref="lane" class="pedal-lane" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel">
    <button class="add" :aria-label="t('editor.addPedal')" @click="add">Ped.</button>
    <div v-for="{ index, left, right, interval, marker } in segments" :key="index"
      class="segment" :style="{ left: left + 'px', width: right - left + 'px' }"
      :class="{ chosen: editor.selection?.kind === 'pedal' && editor.selection.index === index }">
      <i v-if="marker !== null" class="suggested" :style="{ left: marker + 'px' }" />
      <button class="bar" :aria-description="marker !== null ? t('editor.reviewOne') : undefined" :aria-label="t('editor.pedalNumber', { number: index + 1 })" @click="editor.select({ kind: 'pedal', index })" />
      <button v-if="interval.startBeatOffset >= from" class="handle start" :aria-label="t('editor.pedalStart')"
        @pointerdown="begin($event, index, 'startBeatOffset')" />
      <button v-if="interval.endBeatOffset <= until" class="handle end" :aria-label="t('editor.pedalEnd')"
        @pointerdown="begin($event, index, 'endBeatOffset')" />
    </div>
  </div>
</template>

<style scoped>
.pedal-lane { position: relative; height: 32px; user-select: none; }
button { position: absolute; border: 0; padding: 0; cursor: pointer; background: transparent; }
.add { inset: 0; padding-left: 18px; text-align: left; font: italic 15px Georgia, serif; color: #74767d; }
.segment { position: absolute; top: 5px; height: 22px; color: #677589; }
.segment.chosen { color: #0071e3; }
.suggested {
  position: absolute; top: -3px; transform: translateX(-50%); z-index: 1; pointer-events: none;
  width: 7px; height: 7px; border-radius: 50%; background: #af6300; box-shadow: 0 0 0 1.5px white;
}
.bar { inset: 0; color: inherit; background: currentColor; border-radius: 5px; opacity: .23; border-bottom: 2px solid; }
.handle { width: min(45%, 18px); height: 100%; color: inherit; touch-action: none; cursor: ew-resize; }
.handle::after { content: ''; display: block; height: 14px; width: 3px; margin: auto; border-radius: 4px; background: currentColor; }
.start { left: 0; } .end { right: 0; }
</style>
