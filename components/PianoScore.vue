<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ScoreEdits } from '~/shared/score-library/scoreDocument'
import type { ComponentPublicInstance } from 'vue'
import type { ScoreLyricCue, ScoreVersion } from '~/shared/arrangement/types'
import type { PlaybackPosition } from '~/shared/audio/playbackSchedule'
import { normalizeLyrics, type LyricFocus, type LyricPosition } from '~/shared/arrangement/lyrics'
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
}>()

const emit = defineEmits<{
  editScore: [edits: ScoreEdits]
  previewPitch: [pitch: string]
  seekMeasure: [measureIndex: number, progress: number]
  changeLyrics: [lyrics: ScoreLyricCue[][]]
  typingLyrics: [lyrics: ScoreLyricCue[][] | null]
  focusMeasure: [index: number]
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

function containsMeasure(system: ScoreSystem, index: number): boolean {
  return index >= system.startMeasureIndex && index < system.startMeasureIndex + system.measures.length
}

watch(
  () => props.showPlaybackPosition ? props.playbackPosition.measureIndex : null,
  async (measureIndex, previous) => {
    if (measureIndex === null) {
      return
    }

    await nextTick()
    const systemIndex = systems.value.findIndex(system => containsMeasure(system, measureIndex))
    const system = systems.value[systemIndex]
    if (!system) return
    // The lyric controls can temporarily make the row taller than the viewport.
    if (props.editingLyrics && previous != null && containsMeasure(system, previous)) return
    const element = systemElements.get(systemIndex)
    if (element && !isVisible(element)) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  },
)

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
  if (!props.showPlaybackPosition) {
    return 0
  }
  return getScoreSystemProgress(systems.value[systemIndex], props.playbackPosition)
}

function getProgressStyle(systemIndex: number): Record<string, string> {
  return { '--system-progress': `${getProgress(systemIndex) * 100}%` }
}

function handleSystemClick(event: MouseEvent, systemIndex: number): void {
  const target = event.target as HTMLElement
  if (props.editingLyrics || target.closest('[data-progress-control]')) {
    return
  }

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
  const seekTarget = getScoreSystemSeekTarget(
    systems.value[systemIndex],
    Number(input.value),
  )
  emit('seekMeasure', seekTarget.measureIndex, seekTarget.measureProgress)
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
  <div ref="sheet" class="score-sheet" :class="{ 'editing-score': editingLyrics }" :aria-label="t('score.piano')">
    <header class="score-title">
      <h2><button v-if="editingLyrics" class="edit-heading" @click="openDetails">{{ props.title }}</button><template v-else>{{ props.title }}</template></h2>
    </header>
    <p class="score-marking">
      <button v-if="editingLyrics" class="edit-heading" @click="openDetails">♩ = {{ props.tempo }}</button>
      <template v-else>♩ = {{ props.tempo }}</template>
    </p>
    <ScoreEditPanel v-if="editingLyrics && sheet" :sheet="sheet" :editor="editor" :playing="playing" :title="title" :tempo="tempo" />

    <article
      v-for="(system, systemIndex) in systems"
      :key="system.startMeasureIndex"
      :ref="element => setSystemElement(element, systemIndex)"
      class="system-row"
      @click="handleSystemClick($event, systemIndex)"
    >
      <input
        data-progress-control
        class="system-progress"
        type="range"
        min="0"
        max="1"
        step="0.001"
        :value="getProgress(systemIndex)"
        :style="getProgressStyle(systemIndex)"
        :aria-label="t('score.line', { line: systemIndex + 1 })"
        @click.stop
        @pointerdown.stop
        @change="handleSeek($event, systemIndex)"
      >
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
}
</style>
