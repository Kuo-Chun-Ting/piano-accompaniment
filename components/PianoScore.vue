<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ScoreEdits } from '~/shared/score-library/scoreDocument'
import type { ComponentPublicInstance } from 'vue'
import type { ScoreLyricCue, ScoreVersion } from '~/shared/arrangement/types'
import type { PlaybackPosition } from '~/shared/audio/playbackSchedule'
import { normalizeLyrics, type LyricFocus, type LyricPosition } from '~/shared/arrangement/lyrics'
import { positionBeat } from '~/shared/roll/playhead'
import type { Hole } from '~/shared/roll/rollNotes'
import {
  buildScoreSystems,
  getScoreSystemProgress,
  getScoreSystemSeekTarget,
  type ScoreSystem,
} from '~/shared/ui/scoreSystems'

const { t } = useI18n()

const props = defineProps<{
  title: string
  tempo: number
  version: ScoreVersion
  baseVersion?: ScoreVersion
  offset?: number
  playbackPosition: PlaybackPosition
  showPlaybackPosition: boolean
  lyricHistoryDirection?: -1 | 1
  editingLyrics?: boolean
  draftLyrics?: ScoreLyricCue[][]
  playing?: boolean
  /** Follows the notes as drawn instead of the width of each bar. */
  exact?: boolean
  /** Shown one page at a time. The pages are placed from outside, so the sheet does not scroll. */
  paged?: boolean
  covered?: boolean
  /** The key presses of this version, for the exact playhead. */
  holes?: Hole[]
  /** The notes played at this moment. Their noteheads are coloured. */
  sounding?: Hole[]
  /** The speed it is played at, which the mark shows. The score itself keeps `tempo`. */
  practiceTempo?: number
  /** Practice bookmark, as a bar index. */
  ribbon?: number
  /** A note chosen while reading. */
  picked?: string
}>()

const emit = defineEmits<{
  editScore: [edits: ScoreEdits]
  previewPitch: [pitch: string]
  seekMeasure: [measureIndex: number, progress: number]
  changeLyrics: [lyrics: ScoreLyricCue[][]]
  typingLyrics: [lyrics: ScoreLyricCue[][] | null]
  focusMeasure: [index: number]
  pickNote: [note: Hole | undefined]
  openRibbon: []
  moveRibbon: [bar: number]
}>()

const sheet = ref<HTMLElement>()
const editor = useScoreEditor(props, {
  edit: edits => emit('editScore', edits),
  preview: pitch => emit('previewPitch', pitch),
  focus: bar => emit('focusMeasure', bar),
})
function openDetails(): void {
  editor.select({ kind: 'details' })
}
defineExpose({
  selectedNote: computed(() => editor.note),
  selecting: computed(() => editor.selection !== null),
  canSave: () => !editor.invalid, dismissEditor: editor.dismiss,
  selectedSuggestion: computed(() => editor.suggestion?.id), openSuggestion: editor.openSuggestion,
})
const lyricFocus = shallowRef<LyricFocus | null>(null)
type Lyrics = ScoreLyricCue[][]
const beatRange = ref<{anchor: number; end: number} | null>(null)
const layoutLyrics = shallowRef<Lyrics>()
let editorChange: Lyrics | undefined
const moveFocusByDraft = new WeakMap<Lyrics, { before: LyricFocus; after: LyricFocus }>()

function changeDraft(next: Lyrics) {
  editorChange = next
  emit('changeLyrics', next)
}

function rememberMove(move: {before: LyricFocus; after: LyricFocus}) {
  if (editorChange) moveFocusByDraft.set(toRaw(editorChange), move)
}

function clearAppliedFocus(request: LyricFocus) {
  if (lyricFocus.value === request) lyricFocus.value = null
}

function commitLayout() {
  // A field can commit and lose focus before Vue delivers its new props.
  layoutLyrics.value = editorChange ?? props.draftLyrics
}

watch(() => props.editingLyrics, () => {
  lyricFocus.value = null
  beatRange.value = null
  editorChange = undefined
  layoutLyrics.value = props.editingLyrics ? props.draftLyrics : undefined
})
watch(() => props.draftLyrics, (next, previous) => {
  if (!props.editingLyrics || !next) return
  const isEditorChange = editorChange && toRaw(next) === toRaw(editorChange)
  editorChange = undefined
  if (isEditorChange) return
  // The parent replaced the draft from Undo/Redo. Reflow immediately.
  layoutLyrics.value = next
  beatRange.value = null
  if (previous && props.lyricHistoryDirection) {
    const undo = props.lyricHistoryDirection === -1
    const move = moveFocusByDraft.get(toRaw(undo ? previous : next))
    lyricFocus.value = move ? { ...(undo ? move.before : move.after) } : null
  }
})
const readingLyrics = computed(() => normalizeLyrics(props.version.measures.map(measure => measure.lyrics)))
const activeLyric = computed<LyricPosition | null>(previous => {
  if (!props.playing) return null
  const { measureIndex, measureProgress } = props.playbackPosition
  const lyrics = props.editingLyrics ? props.draftLyrics?.[measureIndex] : readingLyrics.value[measureIndex]
  const position = 1 + 4 * measureProgress
  const cue = lyrics?.filter(item => item.startBeat <= position).at(-1)
  if (!cue) return null
  if (previous?.measureIndex === measureIndex && previous.beat === cue.startBeat) return previous
  return { measureIndex, beat: cue.startBeat }
})
const systems = computed(() => {
  const layout = props.editingLyrics && layoutLyrics.value
  const measures = props.version.measures
  return buildScoreSystems(layout
    ? measures.map((measure, i) => ({ ...measure, lyrics: layout[i] ?? measure.lyrics }))
    : measures)
})
const systemElements = new Map<number, HTMLElement>()
const { line, handleAt, moveTarget, headAt, barAt } =
  useRollPlayhead(props, systems, index => systemElements.get(index), sheet)

/** The handle while it is held. Playback must not pull it away. */
const heldHandle = ref<{ row: number, value: number }>()
const playheadX = computed(() => line.value?.x)
const follow = computed(() => !props.covered && !props.paged)

// On a narrow screen the same scroll must bring both the row and the current note into view.
function lineLeft(stage: HTMLElement, row: HTMLElement): number | undefined {
  const head = line.value
  if (!head || stage.scrollWidth <= stage.clientWidth || row !== systemElements.get(head.row)) return
  const rect = row.getBoundingClientRect()
  const x = rect.left - stage.getBoundingClientRect().left + head.x * ((rect.width || head.width) / head.width)
  if (x >= 24 && x < stage.clientWidth * .8) return
  const left = Math.max(0, Math.min(stage.scrollWidth - stage.clientWidth, stage.scrollLeft + x - stage.clientWidth * .25))
  return Math.abs(left - stage.scrollLeft) > 1 ? left : undefined
}

function followLine(): void {
  if (!props.exact || !props.showPlaybackPosition || !follow.value || !line.value) return
  const stage = sheet.value?.closest<HTMLElement>('[data-workspace-scroll]')
  const row = systemElements.get(line.value.row)
  if (!stage || !row) return
  const left = lineLeft(stage, row)
  if (left !== undefined) stage.scrollTo({ left, behavior: 'auto' })
}
watch([playheadX, follow, () => props.showPlaybackPosition], followLine, { flush: 'post' })

// A turn can change the size of every row without changing the paused beat.
let stageObserver: ResizeObserver | undefined
onMounted(() => {
  const stage = sheet.value?.closest<HTMLElement>('[data-workspace-scroll]')
  if (!props.exact || !stage || typeof ResizeObserver === 'undefined') return
  let width = stage.clientWidth
  stageObserver = new ResizeObserver(() => {
    // Toggling the keyboard changes only the height. Keep a paused reader's own position.
    const reflow = stage.clientWidth !== width
    width = stage.clientWidth
    if (!reflow && !props.playing) return
    if (!follow.value || !props.showPlaybackPosition || !line.value) return
    const row = systemElements.get(line.value.row)
    if (row) showWithNext(row, undefined, true)
    followLine()
  })
  stageObserver.observe(stage)
})
onBeforeUnmount(() => stageObserver?.disconnect())

const ribbonDrag = shallowRef<{ id: number, y: number, x: number, bar?: number }>()
const ribbonBar = computed(() => ribbonDrag.value?.bar ?? props.ribbon)
let ribbonMoved = false
function grabRibbon(event: PointerEvent): void {
  if (event.button !== 0 || !event.isPrimary) return
  ribbonMoved = false
  ribbonDrag.value = { id: event.pointerId, x: event.clientX, y: event.clientY }
  window.addEventListener('pointermove', dragRibbon)
  window.addEventListener('pointerup', dropRibbon)
  window.addEventListener('pointercancel', dropRibbon)
}
function dragRibbon(event: PointerEvent): void {
  const held = ribbonDrag.value
  if (held?.id !== event.pointerId) return
  if (held.bar === undefined && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 8) return
  ribbonMoved = true
  ribbonDrag.value = { ...held, bar: barAt(event) ?? held.bar }
}
// The ribbon is drawn again on another row while it is dragged, so the window follows the pointer.
function dropRibbon(event?: PointerEvent): void {
  window.removeEventListener('pointermove', dragRibbon)
  window.removeEventListener('pointerup', dropRibbon)
  window.removeEventListener('pointercancel', dropRibbon)
  const bar = ribbonDrag.value?.bar
  ribbonDrag.value = undefined
  if (event?.type === 'pointerup' && bar !== undefined) emit('moveRibbon', bar)
}
onBeforeUnmount(() => dropRibbon())
function clickRibbon(): void {
  if (!ribbonMoved) emit('openRibbon')
  ribbonMoved = false
}
function stepRibbon(direction: number): void {
  const bar = (props.ribbon ?? 0) + direction
  if (bar >= 0 && bar < props.version.measures.length) emit('moveRibbon', bar)
}

function containsMeasure(system: ScoreSystem, index: number): boolean {
  return index >= system.startMeasureIndex && index < system.startMeasureIndex + system.measures.length
}

// A hidden sheet has no layout. Only reset its scroll after a real stop, not every time an overlay closes.
let returnToStart = false
watch([() => props.showPlaybackPosition, follow], ([active, visible], [wasActive]) => {
  if (!props.exact) return
  if (wasActive !== active) returnToStart = !active
  if (!visible || !returnToStart) return
  returnToStart = false
  sheet.value?.closest<HTMLElement>('[data-workspace-scroll]')?.scrollTo({ top: 0, left: 0 })
}, { flush: 'post' })

watch(
  () => follow.value && props.showPlaybackPosition ? props.playbackPosition.measureIndex : null,
  async (measureIndex, previous) => {
    if (measureIndex === null) return

    await nextTick()
    if (!follow.value) return
    const systemIndex = systems.value.findIndex(system => containsMeasure(system, measureIndex))
    const system = systems.value[systemIndex]
    if (!system) return
    // The lyric controls can temporarily make the row taller than the viewport.
    if (props.editingLyrics && previous != null && containsMeasure(system, previous)) return
    const element = systemElements.get(systemIndex)
    if (props.exact && element) {
      // Within a row the user may look elsewhere on the page.
      const sameRow = previous != null && containsMeasure(system, previous)
      return showWithNext(element, sameRow ? undefined : systemElements.get(systemIndex + 1), previous == null || !props.playing)
    }
    if (element && !isVisible(element)) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  },
)

// Editing draws the row larger, so a short screen may show nothing but the title.
watch(() => props.exact && props.editingLyrics, async on => {
  if (!on || !follow.value) return
  await nextTick()
  const row = systemElements.get(systems.value.findIndex(system => containsMeasure(system, props.playbackPosition.measureIndex)))
  if (row && !isHalfVisible(row)) showWithNext(row, undefined)
})
function isHalfVisible(element: HTMLElement): boolean {
  const { top, height } = element.getBoundingClientRect()
  const bottom = element.closest('[data-workspace-scroll]')?.getBoundingClientRect().bottom ?? window.innerHeight
  return top + height / 2 <= bottom
}

/** Keeps the row being played at the top, so the next one can already be read. */
function showWithNext(element: HTMLElement, next: HTMLElement | undefined, immediate = false): void {
  if (isVisible(element) && (!next || isVisible(next))) return
  const stage = element.closest<HTMLElement>('[data-workspace-scroll]')
  if (!stage) return
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const above = stage.querySelector('[data-score-controls]')?.getBoundingClientRect().bottom ?? stage.getBoundingClientRect().top
  const top = stage.scrollTop + element.getBoundingClientRect().top - above - 10
  const left = lineLeft(stage, element) ?? stage.scrollLeft
  stage.scrollTo({ top, left, behavior: calm || immediate || stage.scrollWidth > stage.clientWidth ? 'auto' : 'smooth' })
}

function setSystemElement(
  element: Element | ComponentPublicInstance | null,
  systemIndex: number,
): void {
  if (element instanceof HTMLElement) {
    systemElements.set(systemIndex, element)
  } else {
    systemElements.delete(systemIndex)
  }
}

function getProgress(systemIndex: number): number {
  if (props.exact && line.value) {
    return heldHandle.value?.row === systemIndex ? heldHandle.value.value : handleAt(systemIndex)
  }
  if (!props.showPlaybackPosition) {
    return 0
  }
  return getScoreSystemProgress(systems.value[systemIndex], props.playbackPosition)
}

function getProgressStyle(systemIndex: number): Record<string, string> {
  return { '--system-progress': `${getProgress(systemIndex) * 100}%` }
}

/** Choosing a note can move the page before the finger lifts. The click then lands on something else, and is not meant for it. */
let pressed: Element | null | undefined
function rememberPress(event: PointerEvent): void {
  pressed = (event.target as Element).closest('button')
}
function dropStrayClick(event: MouseEvent): void {
  const meant = pressed === undefined || pressed === (event.target as Element).closest('button')
  // A click without a pointer comes from the keyboard.
  if (props.editingLyrics && event.detail && !meant) event.stopPropagation()
}

function handleSystemClick(event: MouseEvent, systemIndex: number): void {
  const target = event.target as HTMLElement
  if (props.editingLyrics || target.closest('[data-progress-control]')) {
    return
  }
  // Only the handle moves playback, so touching a note cannot lose the place.
  if (props.exact) return emit('pickNote', headAt(systemIndex, event))

  const element = systemElements.get(systemIndex)
  if (!element) {
    return
  }

  const bounds = element.getBoundingClientRect()
  const progress = Math.min(Math.max((event.clientX - bounds.left) / bounds.width, 0), 1)
  const seekTarget = getScoreSystemSeekTarget(systems.value[systemIndex], progress)
  emit('seekMeasure', seekTarget.measureIndex, seekTarget.measureProgress)
}

function handleSeek(event: Event, systemIndex: number): void {
  const input = event.target as HTMLInputElement
  heldHandle.value = undefined
  const exactTarget = props.exact ? moveTarget(systemIndex, Number(input.value)) : undefined
  const seekTarget = exactTarget ?? getScoreSystemSeekTarget(
    systems.value[systemIndex],
    Number(input.value),
  )
  emit('seekMeasure', seekTarget.measureIndex, seekTarget.measureProgress)
}
function holdHandle(event: Event, row: number): void {
  if (props.exact) heldHandle.value = { row, value: Number((event.target as HTMLInputElement).value) }
}
/** One key press moves one beat. The slider's own step is far too small to hear. */
function stepHandle(event: KeyboardEvent): void {
  const beats = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
  if (!props.exact || !beats) return
  event.preventDefault()
  const last = props.version.measures.length * 4 - 1
  const beat = Math.min(last, Math.max(0, Math.round(positionBeat(props.playbackPosition)) + beats))
  emit('seekMeasure', Math.floor(beat / 4), beat % 4 / 4)
}

function isVisible(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect()
  const stage = element.closest('[data-workspace-scroll]')
  const stageBounds = stage?.getBoundingClientRect()
  const controlsBounds = stage?.querySelector('[data-score-controls]')?.getBoundingClientRect()
  const visibleTop = Math.max(0, stageBounds?.top ?? 0, controlsBounds?.bottom ?? 0)
  const visibleBottom = Math.min(window.innerHeight, stageBounds?.bottom ?? window.innerHeight)
  return rect.top >= visibleTop && rect.bottom <= visibleBottom
}
</script>

<template>
  <div ref="sheet" class="score-sheet" :class="{ 'editing-score': editingLyrics, exact }" :aria-label="t('score.piano')" @pointerdown.capture="rememberPress" @click.capture="dropStrayClick">
    <header class="score-title">
      <h2><button v-if="editingLyrics" class="edit-heading" @click="openDetails">{{ props.title }}</button><template v-else>{{ props.title }}</template></h2>
    </header>
    <p class="score-marking">
      <button v-if="editingLyrics" class="edit-heading" @click="openDetails">♩ = {{ practiceTempo ?? tempo }}</button>
      <template v-else>♩ = {{ practiceTempo ?? tempo }}</template>
    </p>
    <ScoreEditPanel v-if="editingLyrics && sheet" :sheet="sheet" :editor="editor" :playing="playing" :title="title" :tempo="tempo" />

    <article
      v-for="(system, systemIndex) in systems"
      :key="system.startMeasureIndex"
      :ref="element => setSystemElement(element, systemIndex)"
      class="system-row"
      :data-first-bar="system.startMeasureIndex + 1"
      :data-last-bar="system.startMeasureIndex + system.measures.length"
      @click="handleSystemClick($event, systemIndex)"
    >
      <input
        data-progress-control
        class="system-progress"
        :class="{ elsewhere: exact && line && line.row !== systemIndex }"
        type="range"
        min="0"
        max="1"
        step="0.001"
        :value="getProgress(systemIndex)"
        :style="getProgressStyle(systemIndex)"
        :aria-label="t('score.line', { line: systemIndex + 1 })"
        @click.stop
        @pointerdown.stop
        @input="holdHandle($event, systemIndex)"
        @keydown="stepHandle"
        @pointercancel="heldHandle = undefined"
        @blur="heldHandle = undefined"
        @change="handleSeek($event, systemIndex)"
      >
      <!-- A share of the row, because a small screen draws the row smaller than it was laid out. -->
      <i v-if="exact && line?.row === systemIndex && playheadX !== undefined" class="playhead" aria-hidden="true" :style="{ left: playheadX / line.width * 100 + '%' }" />
      <button
        v-if="ribbonBar !== undefined && containsMeasure(system, ribbonBar)" class="ribbon" type="button" data-test="ribbon"
        :class="{ dragging: ribbonDrag?.bar !== undefined }" :aria-label="t('roll.ribbon', { bar: ribbonBar + 1 })" :title="t('roll.ribbon', { bar: ribbonBar + 1 })"
        @pointerdown.stop="grabRibbon" @click.stop="clickRibbon" @keydown.left.prevent="stepRibbon(-1)" @keydown.right.prevent="stepRibbon(1)"
      >{{ ribbonBar + 1 }}</button>
      <PianoScoreSystem
        :aria-label="t('score.staff')"
        :system="system"
        :key-signature="props.version.keySignature"
        :pedal-intervals="props.version.pedalIntervals"
        :active-lyric="activeLyric"
      >
        <template v-if="editingLyrics && draftLyrics" #lyrics="{ anchors, bars }">
          <ScoreNoteLayer v-for="(bar, index) in bars" :key="bar.index" :bar="bar" :first-in-row="index === 0"
            :editor="editor" :measure="version.measures[bar.index]!" />
          <ScoreLyricEditor @focusin="editor.dismiss" v-model:beat-range="beatRange" :lyrics="draftLyrics" :anchors="anchors" :focus-request="lyricFocus" :active-lyric="activeLyric"
            @change="changeDraft" @typing="emit('typingLyrics', $event)" @layout-commit="commitLayout" @move-focus="rememberMove" @focus-request="lyricFocus = $event" @focus-applied="clearAppliedFocus" @focus-measure="emit('focusMeasure', $event)" />
          <ScorePedalLane v-if="bars?.length" :bars="bars" :editor="editor" :length="version.measures.length * 4" />
        </template>
      </PianoScoreSystem>
    </article>
  </div>
</template>

<style scoped>
.score-sheet {
  width: min(1280px, 100%);
  min-width: 760px;
  min-height: 1000px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: 38px 42px 54px;
  background: #fff;
  color: #111;
  box-shadow: 0 10px 30px rgba(0,0,0,.12);
}
.editing-score { padding-bottom: min(50vh, 360px); }
.edit-heading { color: inherit; font: inherit; background: transparent; border: none; cursor: pointer; padding: 4px; border-radius: 8px; }
.edit-heading:hover { background: #0071e314; }
.score-title {
  position: relative;
  margin-bottom: 30px;
  padding: 0 4px;
  text-align: center;
}
.score-title h2 {
  margin: 0;
  font-family: "New York", "Iowan Old Style", "Times New Roman", "Noto Serif TC", serif;
  font-size: 29px;
  font-weight: 500;
  letter-spacing: .04em;
}
.score-marking {
  margin: -16px 0 10px 58px;
  color: #333;
  font-family: "New York", "Times New Roman", serif;
  font-size: 12px;
  font-style: italic;
}
.system-row { margin-bottom: 24px; cursor: pointer; }
.exact .system-row { position: relative; cursor: default; }
.exact .system-progress { height: 20px; margin-top: -8px; }
.exact .system-progress::-webkit-slider-runnable-track { background: #00000014; }
.exact .system-progress::-moz-range-track { background: #00000014; }
.exact .system-progress::-moz-range-progress { background: transparent; }
.exact .system-progress.elsewhere:not(:hover, :focus-visible) { opacity: 0; }
.playhead { position: absolute; z-index: 1; top: 8px; width: 1.5px; margin-left: -.75px; height: 262px; border-radius: 1px; background: var(--accent); opacity: .7; pointer-events: none; }
/* Woven silk, sewn to the edge of the page. */
.ribbon { position: absolute; z-index: 2; top: 22px; left: -47px; width: 42px; height: 69px; padding: 6px 0 12px; border: 0; background: url('~/assets/roll/model/ribbon.webp') 0 0 / 100% 100%; color: #ffeed8; font: 650 13px var(--font); font-variant-numeric: tabular-nums; text-shadow: 0 1px 1px #3c0804; cursor: grab; touch-action: none; }
.ribbon.dragging { cursor: grabbing; opacity: .82; transform: translateY(-2px); }
.ribbon:hover { filter: brightness(1.14); }
.ribbon:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; border-radius: 4px; }
.system-progress {
  --system-progress: 0%;
  display: block;
  width: calc(100% - 24px);
  height: 12px;
  margin: 0 12px -2px;
  border: 0;
  background: transparent;
  cursor: pointer;
  appearance: none;
}
.system-progress::-webkit-slider-runnable-track {
  height: 2px;
  background: linear-gradient(
    to right,
    var(--accent) var(--system-progress),
    #d7d7dc var(--system-progress)
  );
}
.system-progress::-webkit-slider-thumb {
  width: 10px;
  height: 10px;
  margin-top: -4px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 1px 3px rgba(0, 0, 0, .28);
  appearance: none;
}
.system-progress::-moz-range-track { height: 2px; background: #d7d7dc; }
.system-progress::-moz-range-progress { height: 2px; background: var(--accent); }
.system-progress::-moz-range-thumb {
  width: 8px;
  height: 8px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--accent);
}
@media (max-width: 620px) {
  .score-sheet { min-width: 720px; padding: 24px 22px 32px; }
  .score-sheet.exact { padding-left: 46px; }
}
/* On a narrower page the half beats of a full bar lie on top of each other, so editing keeps its width and the page moves sideways. */
@media (max-width: 1100px), (pointer: coarse) { .score-sheet.exact.editing-score { min-width: 1320px; } }
</style>
