<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ScoreEditor } from '~/composables/useScoreEditor'
import { nearestBeat, type BarLayout, type NoteHead } from '~/shared/score-editing/layout'
import { getScoreCueX } from '~/shared/ui/scoreLayout'
import { stepPitch } from '~/shared/score-editing/notes'
import { readChords } from '~/shared/score-editing/markings'
import type { ScoreMeasure } from '~/shared/arrangement/types'

const { t } = useI18n()

const props = defineProps<{ editor: ScoreEditor; bar: BarLayout; measure: ScoreMeasure; firstInRow: boolean }>()
const root = ref<HTMLElement>()
const drag = shallowRef<{ head: NoteHead; start: number; delta: number }>()
const first = computed(() => props.bar.positions[0]!.x)
const end = computed(() => props.bar.positions.at(-1)!.x)
const chords = computed(() => readChords(props.measure).map(chord => ({
  ...chord, x: getScoreCueX(chord.startBeat, props.bar.positions),
})))
const selected = computed(() => props.editor.selection)
const staves = ['treble', 'bass'] as const

function add(event: MouseEvent, staff?: typeof staves[number]): void {
  const bounds = root.value!.getBoundingClientRect()
  const bar = props.bar
  const at = nearestBeat([bar], event.clientX - bounds.left, staff ? 4 : 2)
  if (!staff) return props.editor.select({ kind: 'chord', at })
  const steps = Math.round((bar[staff] - (event.clientY - bounds.top)) / bar.step)
  const pitch = stepPitch(staff === 'treble' ? 'B4' : 'D3', steps, props.editor.signature)
  props.editor.addNote(staff, at, pitch)
}

function active(head: NoteHead): boolean {
  const target = selected.value
  if (target?.kind !== 'note') return false
  const { note, group } = target
  if (head.staff !== note.staff) return false
  if (group) return head.at === target.at
  return head.pitch === note.pitch && head.at >= note.start && head.at < note.start + note.duration
}

function suggested(head: NoteHead): boolean {
  return !!props.editor.noteSuggestion({ staff: head.staff, pitch: head.pitch, start: head.at })
}

function isPanelAnchor(head: NoteHead): boolean {
  const target = selected.value
  return target?.kind === 'note' && target.at === head.at &&
    target.note.staff === head.staff && target.note.pitch === head.pitch
}

function begin(event: PointerEvent, head: NoteHead): void {
  if (event.button !== 0 || !event.isPrimary) return
  const note = props.editor.findNote(head)
  if (!note) return
  const wasSelected = active(head) && selected.value?.kind === 'note' && !selected.value.group
  const touch = event.pointerType === 'touch'
  const group = touch && !wasSelected && props.bar.heads.some(other =>
    other !== head && other.at === head.at && other.staff === head.staff)
  props.editor.select({ kind: 'note', note, at: head.at, group })
  if (touch && !wasSelected) return
  const button = event.currentTarget as HTMLButtonElement
  button.setPointerCapture(event.pointerId)
  drag.value = { head, start: event.clientY, delta: 0 }
}

function move(event: PointerEvent): void {
  if (!drag.value) return
  const delta = Math.round((drag.value.start - event.clientY) / props.bar.step)
  drag.value = { ...drag.value, delta }
}

function release(): void {
  const delta = drag.value?.delta
  drag.value = undefined
  if (delta) props.editor.shift(delta)
}

function keyboardSelect(event: MouseEvent, head: NoteHead): void {
  if (event.detail) return
  const note = props.editor.findNote(head)
  if (note) props.editor.select({ kind: 'note', note, at: head.at, group: false })
}
</script>

<template>
  <div ref="root" class="note-layer">
    <button v-if="bar.index === 0" class="key-zone" :aria-label="t('editor.editKey')"
      :style="{ width: first + 'px', top: bar.treble - 30 + 'px', height: bar.bass - bar.treble + 60 + 'px' }"
      @click="editor.select({ kind: 'details' })" />
    <button class="chord-zone" :aria-label="t('editor.addChord', { bar: bar.index + 1 })"
      :style="{ left: bar.left + 'px', width: end - bar.left + 'px' }" @click="add($event)">
      <span v-if="firstInRow" aria-hidden="true">＋ {{ t('editor.chord') }}</span>
    </button>
    <button v-for="chord in chords" :key="chord.startBeat" class="chord-label"
      :style="{ left: chord.x + 'px', '--room': end - chord.x - 3 + 'px' }"
      @click="editor.select({ kind: 'chord', at: bar.index * 4 + chord.startBeat - 1 })">{{ chord.symbol }}</button>
    <button v-for="staff in staves" :key="staff" class="staff-zone"
      :aria-label="t(staff === 'treble' ? 'editor.addTreble' : 'editor.addBass', { bar: bar.index + 1 })"
      :style="{ left: first + 'px', width: end - first + 'px', top: bar[staff] - 50 + 'px' }"
      @click="add($event, staff)" />
    <button v-for="head in bar.heads" :key="`${head.staff}:${head.at}:${head.pitch}`"
      :aria-label="t('editor.note', { pitch: head.pitch, bar: bar.index + 1, beat: head.at % 4 + 1 })"
      :data-staff="head.staff" :aria-pressed="active(head)" class="head"
      :class="{ 'note-anchor': isPanelAnchor(head), suggested: suggested(head) }"
      :aria-description="suggested(head) ? t('editor.reviewOne') : undefined"
      :style="{ left: head.x + 'px', top: head.y - (drag?.head === head ? drag.delta * bar.step : 0) + 'px' }"
      @pointerdown="begin($event, head)" @pointermove="move" @pointerup="release"
      @pointercancel="drag = undefined" @click="keyboardSelect($event, head)" />
    <i v-if="selected?.kind === 'chord' && Math.floor(selected.at / 4) === bar.index"
      class="chord-anchor" :style="{ left: getScoreCueX(selected.at % 4 + 1, bar.positions) + 'px' }" />
  </div>
</template>

<style scoped>
.note-layer { position: absolute; inset: 0; pointer-events: none; }
button { position: absolute; padding: 0; border: 0; background: transparent; color: #222; pointer-events: auto; cursor: pointer; border-radius: 5px; }
.key-zone:hover, .chord-zone:hover, .chord-label:hover { background: #0071e314; }
.staff-zone { height: 100px; cursor: crosshair; }
.chord-zone, .chord-label { top: 9px; height: 30px; text-align: left; font: 600 14px Georgia, serif; }
.chord-label { width: max-content; transform: translateX(min(0px, calc(var(--room) - 100%))); }
.chord-zone span { color: #74767d; font: 12px var(--font); }
.head { width: 17px; height: 10px; transform: translate(-50%,-50%); border-radius: 50%; cursor: ns-resize; touch-action: none; }
.head.suggested::after {
  content: ''; position: absolute; top: 50%; right: 50%; transform: translate(-6px, -10px);
  width: 7px; height: 7px; border-radius: 50%; background: #af6300; box-shadow: 0 0 0 1.5px white;
}
.head:hover, .head[aria-pressed=true] { background: #097df94d; box-shadow: 0 0 0 3px #0071e329; }
.head[aria-pressed=true] { outline: 1.5px solid #0071e3; }
.chord-anchor { position: absolute; top: 36px; height: 2px; width: 22px; background: #0071e3; }
@media (pointer: coarse) { .head { width: 26px; height: 18px; touch-action: auto; } .head[aria-pressed=true] { touch-action: none; } }
</style>
