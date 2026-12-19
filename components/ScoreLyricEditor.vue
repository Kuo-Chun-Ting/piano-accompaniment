<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  adjacentCue, canMoveTo, getWordLinkState, hasLyricHyphen, lyricAt, lyricPosition, lyricSlot,
  moveLyrics, movingRange, setLyricText, setWordLinks,
  type LyricAnchor, type LyricFocus, type LyricPosition, type LyricSelection,
} from '../shared/arrangement/lyrics'
import type { ScoreLyricCue } from '../shared/arrangement/types'

const { t } = useI18n()

const props = defineProps<{
  lyrics: ScoreLyricCue[][]
  anchors: LyricAnchor[]
  activeLyric?: LyricPosition | null
  focusRequest?: LyricFocus | null
}>()
const emit = defineEmits<{
  change: [lyrics: ScoreLyricCue[][]]
  /** Lyrics with the text still being typed, or null once Esc withdraws it; committing waits for Enter or leaving the field. */
  typing: [lyrics: ScoreLyricCue[][] | null]
  focusMeasure: [index: number]
  focusRequest: [request: LyricFocus]
  focusApplied: [request: LyricFocus]
  moveFocus: [focus: { before: LyricFocus, after: LyricFocus }]
  layoutCommit: []
}>()
const beatRange = defineModel<{ anchor: number, end: number, dragging?: boolean } | null>('beatRange', { default: null })

const root = ref<HTMLElement>()
const active = ref<number | null>(null)
const hasText = ref(false)
const composing = ref(false)
const marks = computed(() => props.anchors.map(anchor => {
  const slot = lyricSlot(anchor)
  const cue = lyricAt(props.lyrics, slot)
  return { ...anchor, slot, text: cue?.text ?? '', hyphen: !!cue && hasLyricHyphen(adjacentCue(props.lyrics, slot, 1)?.cue, cue) }
}))
const words = computed(() => {
  const displayed = marks.value.filter(mark => mark.text || mark.slot === active.value)
  return displayed.map((mark, index) => ({
    ...mark, width: Math.max(1, Math.min(mark.endX, displayed[index + 1]?.x ?? Infinity) - mark.x - 2),
  }))
})
const litSlot = computed(() => props.activeLyric ? lyricSlot(props.activeLyric) : null)
const selection = ref<LyricSelection>({ start: 0, end: 0 })
const actions = computed(() => {
  const range = beatRange.value
  if (!range || range.dragging || range.anchor === range.end) return null
  const end = marks.value.find(mark => mark.slot === range.end)
  if (!end) return null
  const start = marks.value.find(mark => mark.slot === range.anchor)
  return { x: start ? Math.min(start.x, end.x) : end.x, ...getWordLinkState(props.lyrics, range.anchor, range.end) }
})

function isSelected(slot: number): boolean {
  const range = beatRange.value
  return !!range && slot >= Math.min(range.anchor, range.end) && slot <= Math.max(range.anchor, range.end)
}

function linkWords(linked: boolean): void {
  const range = beatRange.value
  if (!range) return
  const next = setWordLinks(props.lyrics, range.anchor, range.end, linked)
  if (next !== props.lyrics) emit('change', next)
}

function scoreElement() {
  return root.value?.closest<HTMLElement>('.score-sheet') ?? root.value
}

function beatButton(slot: number) {
  return scoreElement()?.querySelector<HTMLButtonElement>(`[data-beat-slot="${slot}"]`)
}

function beatAtPoint(event: PointerEvent): number | null {
  const hit = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target
  if (!(hit instanceof Element) || !scoreElement()?.contains(hit)) return null
  const row = hit.closest('.lyric-counts')
  if (!row) return null
  const exact = hit.closest<HTMLElement>('[data-beat-slot]')
  if (exact) return Number(exact.dataset.beatSlot)
  let nearest: HTMLElement | null = null
  let distance = Infinity
  for (const beat of row.querySelectorAll<HTMLElement>('[data-beat-slot]')) {
    const rect = beat.getBoundingClientRect()
    const dx = Math.abs(rect.left + rect.width / 2 - event.clientX)
    if (dx < distance) {
      nearest = beat
      distance = dx
    }
  }
  return nearest ? Number(nearest.dataset.beatSlot) : null
}

let endBeatGesture: (() => void) | undefined
let suppressBeatClick = false
let holdingTouch = false
function startBeatGesture(event: PointerEvent, slot: number): void {
  if (event.button !== 0 || composing.value) return
  endBeatGesture?.()
  suppressBeatClick = false
  const touch = event.pointerType === 'touch'
  if (!touch) event.preventDefault()
  const button = event.currentTarget as HTMLElement
  let selecting = false
  let endSlot = slot
  const begin = () => {
    selecting = true
    suppressBeatClick = true
    holdingTouch = touch
    button.focus({ preventScroll: true })
    beatRange.value = { anchor: slot, end: slot, dragging: true }
  }
  const timer = touch ? window.setTimeout(begin, 450) : undefined
  const update = (move: PointerEvent) => {
    if (move.pointerId !== event.pointerId) return
    if (!selecting) {
      if (Math.hypot(move.clientX - event.clientX, move.clientY - event.clientY) < 5) return
      if (touch) {
        suppressBeatClick = true
        endBeatGesture?.()
        return
      }
      begin()
    }
    const end = beatAtPoint(move)
    if (end !== null && end !== endSlot) {
      endSlot = end
      beatRange.value = { anchor: slot, end, dragging: true }
    }
  }
  const finish = (up: PointerEvent) => {
    if (up.pointerId !== event.pointerId) return
    if (up.type === 'pointerup' && selecting) {
      update(up)
      selectBeats(slot, endSlot)
      beatButton(endSlot)?.focus({ preventScroll: true })
    } else if (selecting) {
      beatRange.value = null
    }
    endBeatGesture?.()
  }
  endBeatGesture = () => {
    window.clearTimeout(timer)
    holdingTouch = false
    window.removeEventListener('pointermove', update)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
    endBeatGesture = undefined
  }
  window.addEventListener('pointermove', update)
  window.addEventListener('pointerup', finish)
  window.addEventListener('pointercancel', finish)
}

function selectBeats(anchor: number, end: number): void {
  beatRange.value = { anchor, end }
  emit('focusMeasure', lyricPosition(end).measureIndex)
}

function clickBeat(event: MouseEvent, slot: number, length: number): void {
  if (suppressBeatClick && event.detail) return
  const range = beatRange.value
  if (range && range.anchor === range.end && slot !== range.anchor) {
    selectBeats(range.anchor, slot)
    beatButton(slot)?.focus()
    return
  }
  beatRange.value = null
  const request = { ...lyricPosition(slot), start: length, end: length }
  emit('focusRequest', request)
  focusSlot(slot, request)
}

function onBeatKey(event: KeyboardEvent, slot: number): void {
  if (event.key === 'Escape') {
    beatRange.value = null
    return
  }
  if (!event.shiftKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  const end = slot + (event.key === 'ArrowLeft' ? -1 : 1)
  const button = beatButton(end)
  if (!button) return
  selectBeats(beatRange.value?.anchor ?? slot, end)
  button.focus()
}

function field(slot: number): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>(`[data-lyric-slot="${slot}"]`) ?? null
}

function activate(slot: number): void {
  beatRange.value = null
  if (active.value !== slot) {
    commit()
    active.value = slot
    composing.value = false
    hasText.value = Boolean(lyricAt(props.lyrics, slot)?.text)
    selection.value = { start: 0, end: 0 }
  }
  emit('focusMeasure', lyricPosition(slot).measureIndex)
}

function commit(): void {
  if (active.value === null) return
  const element = field(active.value)
  const slot = active.value
  active.value = null
  composing.value = false
  if (!element) return
  const next = setLyricText(props.lyrics, slot, element.textContent ?? '')
  const savedText = lyricAt(next, slot)?.text ?? ''
  if (element.textContent !== savedText) element.textContent = savedText
  if (next !== props.lyrics) emit('change', next)
}

function reportTyping(element: HTMLElement): void {
  hasText.value = Boolean(element.textContent?.trim())
  if (composing.value || active.value === null) return
  emit('typing', setLyricText(props.lyrics, active.value, element.textContent ?? ''))
}

function onBlur(event: FocusEvent): void {
  const owner = event.currentTarget as HTMLElement
  if (Number(owner.dataset.lyricSlot ?? owner.dataset.moveSlot) !== active.value) return
  const next = event.relatedTarget as HTMLElement | null
  if (next && (next === field(active.value) || (root.value?.contains(next) && next.closest('.lyric-moves')))) return
  commit()
}

let moveOrigin: Element | null = null
function onRowBlur(event: FocusEvent): void {
  const next = event.relatedTarget
  if (next instanceof Node && root.value?.contains(next)) return
  if (event.target !== moveOrigin) emit('layoutCommit')
  moveOrigin = null
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing || composing.value || active.value === null) return
  if (event.key === 'Escape') {
    const input = field(active.value)
    if (input) input.textContent = lyricAt(props.lyrics, active.value)?.text ?? ''
    emit('typing', null)
  } else if (event.key !== 'Enter') return
  event.preventDefault()
  const element = event.currentTarget as HTMLElement
  element.blur()
}

function readSelection(element: HTMLElement): LyricSelection {
  const current = window.getSelection()
  if (!current?.rangeCount) return selection.value
  const range = current.getRangeAt(0)
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) return selection.value
  const prefix = document.createRange()
  prefix.selectNodeContents(element)
  prefix.setEnd(range.startContainer, range.startOffset)
  const start = prefix.toString().length
  selection.value = { start, end: start + range.toString().length }
  return selection.value
}

function selectRange(element: HTMLElement, desired: LyricSelection): void {
  const range = document.createRange()
  range.selectNodeContents(element)
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let before = 0
  let foundStart = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const after = before + (node.textContent?.length ?? 0)
    if (!foundStart && desired.start <= after) {
      range.setStart(node, desired.start - before)
      foundStart = true
    }
    if (desired.end <= after) {
      range.setEnd(node, desired.end - before)
      break
    }
    before = after
  }
  const current = window.getSelection()
  current?.removeAllRanges()
  current?.addRange(range)
  selection.value = desired
}

function focusSlot(slot: number, range: LyricSelection, request?: LyricFocus): void {
  activate(slot)
  nextTick(() => {
    const element = field(slot)
    if (!element || active.value !== slot) return
    element.focus()
    hasText.value = Boolean(element.textContent?.trim())
    selectRange(element, range)
    // Focusing can reflow the row we just left, replacing this element on the next render.
    if (request) nextTick(() => {
      if (document.activeElement === element) emit('focusApplied', request)
    })
  })
}

let handledFocus: LyricFocus | null = null
watch([() => props.focusRequest, marks], ([request]) => {
  if (!request || request === handledFocus || !marks.value.some(mark => mark.slot === lyricSlot(request))) return
  handledFocus = request
  focusSlot(lyricSlot(request), request, request)
}, { immediate: true })

function applyMove(to: number, dragging = false): void {
  const from = active.value
  if (from === null || composing.value) return
  const element = field(from)
  if (!element) return
  const text = element.textContent ?? ''
  const selected = readSelection(element)
  const range = movingRange(text, selected, to - from)
  if (!dragging && (range.start !== selected.start || range.end !== selected.end)) {
    element.focus()
    selectRange(element, range)
    return
  }
  const edited = setLyricText(props.lyrics, from, text)
  const length = lyricAt(edited, from)?.text.length ?? 0
  const savedOffset = (offset: number) => Math.min(text.slice(0, offset).replace(/[\r\n]+/g, ' ').trimStart().length, length)
  const savedRange = { start: savedOffset(range.start), end: savedOffset(range.end) }
  if (savedRange.start === savedRange.end) return
  const result = moveLyrics(edited, from, to, savedRange)
  if (!result) return
  moveOrigin = document.activeElement
  active.value = null
  emit('change', result.lyrics)
  const after = { ...lyricPosition(to), ...result.selection }
  emit('moveFocus', { before: { ...lyricPosition(from), ...savedRange }, after })
  emit('focusRequest', after)
  if (marks.value.some(mark => mark.slot === to)) focusSlot(to, result.selection)
}

const drag = ref<{ slot: number, x: number, text: string } | null>(null)
let endDrag: (() => void) | undefined
function startDrag(event: PointerEvent, slot: number): void {
  if (active.value !== slot || composing.value || event.button !== 0) return
  const element = event.currentTarget as HTMLElement
  const selected = readSelection(element)
  if (selected.start === selected.end) return
  const nativeRange = window.getSelection()?.getRangeAt(0)
  const inside = Array.from(nativeRange?.getClientRects() ?? []).some(rect =>
    event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom)
  if (!inside) return
  event.preventDefault()
  endDrag?.()
  const candidates = marks.value.filter(mark => mark.slot === slot || canMoveTo(props.lyrics, slot, mark.slot))
  const text = element.textContent ?? ''
  const update = (move: PointerEvent) => {
    if (move.pointerId !== event.pointerId) return
    const bounds = root.value?.getBoundingClientRect()
    if (!bounds || move.clientY < bounds.top || move.clientY > bounds.bottom
      || Math.hypot(move.clientX - event.clientX, move.clientY - event.clientY) < 4) {
      drag.value = null
      return
    }
    const x = move.clientX - bounds.left
    const nearest = candidates.reduce((best, mark) => Math.abs(mark.x - x) < Math.abs(best.x - x) ? mark : best)
    const range = movingRange(text, selected, nearest.slot - slot)
    drag.value = nearest.slot === slot ? null : { ...nearest, text: text.slice(range.start, range.end) }
  }
  const drop = (up: PointerEvent) => {
    if (up.pointerId !== event.pointerId) return
    update(up)
    const target = drag.value
    endDrag?.()
    if (target) applyMove(target.slot, true)
  }
  endDrag = () => {
    window.removeEventListener('pointermove', update)
    window.removeEventListener('pointerup', drop)
    window.removeEventListener('pointercancel', cancel)
    drag.value = null
    endDrag = undefined
  }
  const cancel = (cancelled: PointerEvent) => {
    if (cancelled.pointerId === event.pointerId) endDrag?.()
  }
  window.addEventListener('pointermove', update)
  window.addEventListener('pointerup', drop)
  window.addEventListener('pointercancel', cancel)
}

onBeforeUnmount(() => {
  endDrag?.()
  endBeatGesture?.()
})
defineExpose({ commit })
</script>

<template>
  <div ref="root" class="score-lyric-editor" @click.stop @focusin="moveOrigin = null" @focusout="onRowBlur">
    <div class="lyric-counts" @touchmove="holdingTouch && $event.preventDefault()" @contextmenu.prevent>
      <button v-for="mark in marks" :key="mark.slot" type="button" class="lyric-count"
        :aria-label="t('lyrics.position', { bar: mark.measureIndex + 1, beat: mark.beat })"
        :data-beat-slot="mark.slot" :aria-pressed="isSelected(mark.slot)"
        :tabindex="beatRange && beatRange.end !== mark.slot ? -1 : 0"
        :title="t('lyrics.select')"
        :class="{ filled: mark.text, selected: isSelected(mark.slot), current: (drag?.slot ?? active) === mark.slot || litSlot === mark.slot }"
        :style="{ left: mark.x + 'px' }"
        @pointerdown="startBeatGesture($event, mark.slot)" @keydown="onBeatKey($event, mark.slot)"
        @click="clickBeat($event, mark.slot, mark.text.length)">
        {{ Number.isInteger(mark.beat) ? mark.beat : '·' }}
      </button>
    </div>
    <div v-if="actions" class="lyric-pop lyric-range-actions" :style="{ '--anchor': actions.x + 'px' }">
      <button type="button" :disabled="!actions.canJoin" :aria-label="t('lyrics.linkSyllables')" :title="t('lyrics.linkSyllables')" @click="linkWords(true)">{{ t('lyrics.link') }}</button>
      <button type="button" :disabled="!actions.canUnlink" :aria-label="t('lyrics.unlinkSyllables')" :title="t('lyrics.unlinkSyllables')" @click="linkWords(false)">{{ t('lyrics.unlink') }}</button>
    </div>
    <div class="lyric-words">
      <template v-for="word in words" :key="word.slot">
        <span :data-lyric-slot="word.slot" :data-saved-text="word.text"
          class="lyric-word" :class="{ lit: litSlot === word.slot, selected: isSelected(word.slot), 'word-hyphen': word.hyphen }" :style="{ marginLeft: word.x + 'px', width: isSelected(word.slot) ? 'fit-content' : word.width + 'px', maxWidth: word.width + 'px' }"
          contenteditable="plaintext-only" role="textbox" tabindex="0" :aria-label="t('lyrics.field', { bar: word.measureIndex + 1, beat: word.beat })"
          :spellcheck="false" @focus="activate(word.slot)" @focusout="onBlur" @keydown="onKey"
          @input="reportTyping($event.currentTarget as HTMLElement)"
          @compositionstart="composing = true" @compositionend="composing = false; reportTyping($event.currentTarget as HTMLElement)"
          @pointerdown="startDrag($event, word.slot)" @pointerup="readSelection($event.currentTarget as HTMLElement)"
          @keyup="readSelection($event.currentTarget as HTMLElement)" @dragstart.prevent>{{ word.text }}</span>
        <div v-if="active === word.slot && hasText && !beatRange" class="lyric-pop lyric-moves" :data-move-slot="word.slot" :style="{ '--anchor': word.x + 'px' }"
          @pointerdown.prevent @focusout="onBlur">
          <button v-for="direction in [-1, 1]" :key="direction" type="button"
            :aria-label="t(direction < 0 ? 'lyrics.earlier' : 'lyrics.later')"
            :title="t(direction < 0 ? 'lyrics.earlier' : 'lyrics.later')"
            :disabled="composing || !canMoveTo(lyrics, word.slot, word.slot + direction)"
            @click="applyMove(word.slot + direction)">{{ direction < 0 ? '‹ ½' : '½ ›' }}</button>
        </div>
      </template>
      <span v-if="drag" class="lyric-drag-preview" :style="{ marginLeft: drag.x + 'px' }">{{ drag.text }}</span>
    </div>
  </div>
</template>

<style scoped>
.score-lyric-editor { container-type: inline-size; position: relative; display: flex; flex-direction: column; padding-bottom: 4px; color: #25262a; }
.lyric-counts { position: relative; height: 25px; user-select: none; -webkit-touch-callout: none; }
.lyric-count.selected, .lyric-word.selected { background: #d6eaff; color: #164c7c; }
.lyric-word.word-hyphen::after { content: '‐'; padding-inline-start: .12em; }
.lyric-count { position: absolute; top: 0; transform: translateX(-50%); padding: 0 2px; min-width: 14px; height: 22px; border: 0; border-radius: 4px; background: transparent; color: #777980; font: 11px/1 system-ui, sans-serif; cursor: pointer; }
.lyric-count.filled { color: #353941; font-weight: 650; }
.lyric-count.current, .lyric-count:hover { background: #e2efff; color: #095bac; }
.lyric-words { display: grid; min-height: 22px; grid-template-columns: minmax(0, 1fr); }
.lyric-word, .lyric-drag-preview { grid-area: 1 / 1; justify-self: start; align-self: start; font: 13pt/22px 'Iowan Old Style', 'Noto Serif TC', serif; white-space: pre-wrap; overflow-wrap: anywhere; }
.lyric-word { min-height: 22px; outline: none; cursor: text; }
.lyric-word:hover, .lyric-word:focus { text-decoration: underline; text-decoration-color: #6a94c3; text-underline-offset: 3px; }
.lyric-word:focus { touch-action: none; }
.lit, .lyric-drag-preview { color: #0864b8; }
.lyric-drag-preview { z-index: 1; background: #edf6ff; pointer-events: none; }
.lyric-pop {
  --left: clamp(0px, calc(var(--anchor) - 5px), calc(100cqw - var(--pop-width)));
  position: relative; width: var(--pop-width); box-sizing: border-box;
  display: inline-flex; align-items: center; margin: 7px 0 2px var(--left); padding: 3px;
  color: #fff; background: #242427; border-radius: 9px; box-shadow: 0 3px 9px #0003;
}
.lyric-pop::before {
  content: ''; position: absolute; top: -4px;
  left: clamp(8px, calc(var(--anchor) - var(--left)), calc(100% - 12px));
  border: 4px solid transparent; border-top: 0; border-bottom: 4px solid #242427;
}
.lyric-pop button { flex: 1; height: 30px; padding: 0; border: 0; border-radius: 6px; color: inherit; background: transparent; font: 500 13px system-ui,sans-serif; cursor: pointer; }
.lyric-pop button + button { border-left: 1px solid #ffffff30; }
.lyric-pop button:hover:enabled, .lyric-pop button:focus-visible { background: #ffffff26; }
.lyric-pop button:disabled { color: #aaaab0; cursor: default; }
.lyric-moves { --pop-width: 80px; grid-area: 2 / 1; justify-self: start; }
.lyric-range-actions { --pop-width: 108px; order: 1; }
</style>
