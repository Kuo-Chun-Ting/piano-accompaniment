<script setup lang="ts">
import { isPlayingOrLoading } from '~/shared/audio/playbackStatus'
import { asScoreError, type ScoreError } from '~/shared/score-library/scoreError'
import { scoreErrorText } from '~/shared/ui/scoreErrorText'
import { useI18n } from 'vue-i18n'
import { analyzeScore, transposeVersion } from '~/shared/arrangement/transpose'
import ScoreExportMenu from './ScoreExportMenu.vue'
import ScoreKeyControl from './ScoreKeyControl.vue'
import StudioSurface from './StudioSurface.vue'
import type { ScoreLyricCue, ScoreSuggestion, ScoreVersion } from '~/shared/arrangement/types'
import type { ScoreData } from '~/shared/schemas/scoreData'
import type { ExportScore } from '~/shared/score-library/scoreFile'
import type { SaveScore } from '~/composables/useScoreDraft'
import type { NoteSpan } from '~/shared/score-editing/notes'
import { applyNotation, type ScoreEdits } from '~/shared/score-library/scoreDocument'
import { readTimeline } from '~/shared/arrangement/scoreTimeline'
import { getMeasureSeekSeconds } from '~/shared/audio/playbackSchedule'
import { normalizePlaybackBpm } from '~/shared/audio/playbackTempo'
import { pitchToMidi, sharpNames, spellPitch } from '~/shared/arrangement/pitch'
import type { KeyMark } from '~/shared/roll/keyboard'
import { positionBeat } from '~/shared/roll/playhead'
import type { Hole } from '~/shared/roll/rollNotes'
import type { RollPlayer } from '~/shared/roll/rollPlayer'

const { t } = useI18n()

const props = defineProps<{
  data: ScoreData
  saveScore?: SaveScore
  exportScore?: ExportScore
  scoreDraft?: ScoreEdits
  sourceVersion?: ScoreVersion
  correctedSignature?: ScoreEdits['keySignature']
  transposeOffset?: number
  /** Adds the keys, the exact playhead and the practice ribbon. */
  studio?: boolean
  volume?: number
  /** The roll, the room or a sheet is in front. The player keeps going. */
  covered?: boolean
  /** Where this song was left, in beats. */
  resumeBeat?: number
  ribbon?: number
}>()
const emit = defineEmits<{
  draftChange: [edits: ScoreEdits | null], transpose: [offset: number]
  /** The user asked to edit, unlike a stored draft that opens by itself. */
  edit: [], rest: [beat: number], 'update:ribbon': [bar: number | undefined]
}>()

const workspace = ref<HTMLElement | null>(null)
const scoreStage = ref<HTMLElement | null>(null)
const playbackSourceMenu = ref<HTMLDetailsElement | null>(null)
const {
  status: playbackStatus,
  awaitingStart,
  error: playbackError,
  mode: playbackMode,
  position: playbackPosition,
  previewPitch,
  playAfterOpening,
  togglePlayback,
  seekPlayback,
  changePlaybackTempo,
  setPlaybackMode,
  stopPlayback: stopSound,
  pausePlayback,
  locatePlayback,
} = usePianoPlayback(() => props.data.referenceAudio, () => timeline.value, () => props.volume ?? 100)
const practiceBpm = ref<number | null>(null)
const exporting = ref(false)
const exportError = shallowRef<ScoreError>()
const { editing, saving, saved, draft, error: editError, canUndo, canRedo, dirty, begin, change, step, close, finish } = useScoreDraft()
const focusedMeasure = ref(0)
const replayingBar = ref<number | null>(null)

const offset = ref(props.transposeOffset ?? 0)
const edits = computed(() => editing.value ? draft.value : saved.value)
const scoreTitle = computed(() => edits.value?.title ?? props.data.title)
const sourceBpm = computed(() => edits.value?.tempo ?? props.data.tempo)
const playbackBpm = computed(() => practiceBpm.value ?? normalizePlaybackBpm(sourceBpm.value))
const bars = computed(() => edits.value?.bars)
const pedalIntervals = computed(() => edits.value?.pedalIntervals)
const signature = computed(() => edits.value?.keySignature ?? props.correctedSignature)
const startBeat = computed(() => edits.value?.playbackStartBeat)
const reviewed = computed(() => edits.value?.reviewed)
const baseVersion = computed(() => {
  const source = props.data.version
  if (!reviewed.value && !bars.value && !pedalIntervals.value && !signature.value && startBeat.value === undefined) return source
  return applyNotation(source, {
    reviewed: reviewed.value, bars: bars.value, keySignature: signature.value, pedalIntervals: pedalIntervals.value, playbackStartBeat: startBeat.value,
  })
})
// Reopening a saved score must not infer a new key from the user's edits.
const originalVersion = computed(() => props.sourceVersion ?? props.data.version)
const originalKey = computed(() => analyzeScore(originalVersion.value, signature.value))
const tonality = computed(() => {
  if (baseVersion.value === originalVersion.value) return originalKey.value
  const { minOffset, maxOffset } = analyzeScore(baseVersion.value)
  return { ...originalKey.value, minOffset, maxOffset }
})
const currentVersion = computed(() => {
  const version = transposeVersion(baseVersion.value, offset.value, tonality.value)
  const lyrics = saved.value?.lyrics
  if (!lyrics || editing.value) return version
  return { ...version, measures: version.measures.map((measure, i) => ({ ...measure, lyrics: lyrics[i]! })) }
})
const timeline = computed(() => readTimeline(currentVersion.value))
const scoreDurationSeconds = computed(() =>
  getMeasureSeekSeconds(currentVersion.value.measures.length, 0, playbackBpm.value),
)
const showPlaybackPosition = computed(() =>
  !awaitingStart.value && (playbackStatus.value !== 'idle' || playbackPosition.value.elapsedSeconds > 0),
)
const playbackSourceLabel = computed(() =>
  playbackMode.value === 'reference' ? t('playback.piano') : t('common.score'),
)

async function replayMeasure() {
  if (replayingBar.value !== null && playbackStatus.value === 'playing') {
    stopPlayback()
    return
  }
  replayingBar.value = focusedMeasure.value
  await seekPlayback(currentVersion.value, playbackBpm.value, getMeasureSeekSeconds(focusedMeasure.value, 0, playbackBpm.value))
}
watch(() => playbackPosition.value.measureIndex, index => {
  if (replayingBar.value !== null && index > replayingBar.value) stopPlayback()
})
watch(playbackStatus, status => {
  if (status === 'idle' || status === 'paused') replayingBar.value = null
})
watch(editing, enabled => { if (!enabled) replayingBar.value = null })
/** Text still being typed in a lyric field, kept so a reload does not lose it; a committed edit replaces it. */
const typingLyrics = shallowRef<ScoreLyricCue[][] | null>(null)
watch([draft, editing], () => { typingLyrics.value = null })
const pendingDraft = computed(() => {
  if (!editing.value) return null
  if (typingLyrics.value) return { ...draft.value, lyrics: typingLyrics.value }
  return dirty.value ? draft.value : null
})
watch(pendingDraft, edits => emit('draftChange', edits))
watch(offset, value => emit('transpose', value))
onMounted(() => {
  if (!props.scoreDraft || !props.saveScore) return
  beginEdit()
  change(toRaw(props.scoreDraft))
})

function beginEdit() {
  focusedMeasure.value = showPlaybackPosition.value ? playbackPosition.value.measureIndex : 0
  begin(currentVersion.value.measures.map(measure => measure.lyrics))
}

function flushLyricField() {
  const field = document.activeElement
  if (field instanceof HTMLElement && field.matches('.score-lyric-editor [role="textbox"]')) field.blur()
}

const discardDialog = ref<HTMLDialogElement>()

function cancelEdit() {
  flushLyricField()
  if (!dirty.value) return close()
  discardDialog.value?.showModal()
}

function discardChanges() {
  discardDialog.value?.close()
  close()
}

const scoreSheet = ref<{
  selectedNote?: NoteSpan | null
  selecting?: boolean
  canSave?: () => boolean
  dismissEditor?: () => void
  selectedSuggestion?: string
  openSuggestion: (issue: ScoreSuggestion) => void
}>()
const suggestions = computed(() => editing.value ? currentVersion.value.suggestions ?? [] : [])
const selectedIndex = computed(() => suggestions.value.findIndex(s => s.id === scoreSheet.value?.selectedSuggestion))

function navigateSuggestion(direction: 1 | -1) {
  flushLyricField()
  // A resolved suggestion has disappeared. Use its original place to resume in either direction.
  const order = props.data.version.suggestions ?? []
  const from = scoreSheet.value?.selectedSuggestion ?? reviewed.value?.at(-1)
  const index = order.findIndex(s => s.id === from)
  const start = index < 0 && direction < 0 ? 0 : index
  const pending = new Map(suggestions.value.map(issue => [issue.id, issue]))
  for (let step = 1; step <= order.length; step++) {
    const position = (start + direction * step + order.length) % order.length
    const target = pending.get(order[position]!.id)
    if (target) return scoreSheet.value?.openSuggestion(target)
  }
}

function saveEdit() {
  if (scoreSheet.value?.canSave?.() === false) return
  flushLyricField()
  if (props.saveScore) void finish(props.saveScore)
}

const historyDirection = ref<-1 | 1>(-1)
function stepHistory(direction: -1 | 1) {
  scoreSheet.value?.dismissEditor?.()
  historyDirection.value = direction
  step(direction)
}

function handleHistoryKey(event: KeyboardEvent) {
  // The physical Z key, so an input method that reports its own character still undoes.
  const z = event.code === 'KeyZ' || event.key.toLowerCase() === 'z'
  if (!editing.value || saving.value || event.isComposing || !(event.metaKey || event.ctrlKey) || !z) return
  // Keep the browser's typing history while the text field contains an uncommitted edit.
  const target = event.target
  if (target instanceof HTMLElement && target.matches('input, textarea')) return
  const field = target instanceof HTMLElement ? target.closest<HTMLElement>('[contenteditable="plaintext-only"]') : null
  if (field && field.textContent !== field.dataset.savedText) return
  event.preventDefault()
  stepHistory(event.shiftKey ? 1 : -1)
}
function guardUnload(event: BeforeUnloadEvent) {
  if (!editing.value) return
  const field = document.activeElement
  const pending = field instanceof HTMLElement && field.matches('.score-lyric-editor [role="textbox"]')
    && (field.textContent ?? '').trim() !== (field.dataset.savedText ?? '')
  if (dirty.value || pending) event.preventDefault()
}

const readingNeighbors = ref<HTMLElement | null>(null)
const { reading, exitIdle, pageIndex, pageCount, sheetStyle, neighborStyle, enter: enterReading, leave: leaveReading, showBar, showExit, refreshNeighbors, turnPage } = useReadingMode({
  root: workspace,
  stage: scoreStage,
  neighbors: readingNeighbors,
  canEnter: () => !editing.value && !props.covered && playbackStatus.value !== 'loading',
  // The studio keeps its keys and playback on the page, so the music can go on.
  beforeEnter: () => { if (!props.studio && playbackStatus.value === 'playing') void handlePlayback() },
})
watch(playbackBpm, () => refreshNeighbors('.score-marking'), { flush: 'post' })

/** Keys that fast paper has only just passed. */
const passed = shallowRef<Hole[]>([])
const { holes, performance, pressed, upcoming, view: keyView } = useRollKeys(currentVersion, timeline, playbackPosition, showPlaybackPosition, passed)
const keysOpen = useRollPreference('keys')
const keysAhead = useRollPreference('ahead')
const narrow = useRollMedia('(max-width: 620px)')
const keySpan = computed(() => narrow.value ? keyView.value : undefined)
const instrument = ref<HTMLElement | null>(null)
/** A temporary key preview. The editor can keep its selection after playback takes over. */
const picked = shallowRef<KeyMark & { start: number, id?: string }>()
/** On a phone the edit panel takes the same place as the keys. Held sideways, the phone has no height for them during any editing. */
const low = useRollMedia('(max-height: 480px)')
const keysCovered = computed(() => editing.value && (low.value || (narrow.value && Boolean(scoreSheet.value?.selecting))))
const markedBar = computed(() => picked.value ? Math.floor(picked.value.start / 4) : playbackPosition.value.measureIndex)

function pickNote(note: Hole | undefined): void {
  picked.value = note
  if (!note) return
  void playKey(note.midi)
}
function playKey(midi: number): Promise<void> {
  return auditionPitch(spellPitch(midi, sharpNames))
}
function auditionPitch(pitch: string): Promise<void> {
  if (props.studio && isPlayingOrLoading(playbackStatus.value)) pausePlayback()
  return previewPitch(pitch)
}
function showEditorKey(note: NoteSpan | null | undefined): void {
  if (!props.studio) return
  if (note && isPlayingOrLoading(playbackStatus.value)) pausePlayback()
  picked.value = note ? { midi: pitchToMidi(note.pitch), staff: note.staff, start: note.start } : undefined
}
watch(() => editing.value ? scoreSheet.value?.selectedNote : undefined, showEditorKey)
function previewEditorPitch(pitch: string): Promise<void> {
  // A second click on the same note auditions it without changing the selection.
  const note = scoreSheet.value?.selectedNote
  if (note?.pitch === pitch) showEditorKey(note)
  return auditionPitch(pitch)
}
watch(playbackStatus, status => { if (status !== 'paused') picked.value = undefined })
watch(() => props.covered, covered => {
  if (!covered) return
  picked.value = undefined
  flushLyricField()
  scoreSheet.value?.dismissEditor?.()
})

function stopPlayback(): void {
  picked.value = undefined
  stopSound()
}

/** Reflect the new beat immediately, even when the audio still needs to load. */
async function locate(progress: number): Promise<void> {
  picked.value = undefined
  const sound = locatePlayback(currentVersion.value, playbackBpm.value, progress)
  rest()
  showPlayingPage()
  await sound
}
const STILL_MS = 200
let still: ReturnType<typeof setTimeout> | undefined
/** Paper under a hand moves every frame, so its place within a bar is remembered once it lies still. */
function scroll(progress: number): void {
  picked.value = undefined
  void locatePlayback(currentVersion.value, playbackBpm.value, progress)
  clearTimeout(still)
  still = setTimeout(rest, STILL_MS)
}
onBeforeUnmount(() => clearTimeout(still))
function rest(): void {
  emit('rest', positionBeat(playbackPosition.value))
}
if (props.studio) {
  watch([() => playbackPosition.value.measureIndex, playbackStatus], rest)
  onMounted(() => {
    const progress = (props.resumeBeat ?? 0) / (currentVersion.value.measures.length * 4)
    if (progress > 0 && progress < 1) void locatePlayback(currentVersion.value, playbackBpm.value, progress)
  })
  watch(() => playbackPosition.value.measureIndex, showPlayingPage)
  // While paused, opening the page or choosing a note leaves the reader where they are. So does a new tempo, which only loads for a moment.
  watch([reading, () => isPlayingOrLoading(playbackStatus.value)], ([, on]) => { if (on) showPlayingPage() })
}
function showPlayingPage(): void {
  if (reading.value) showBar(playbackPosition.value.measureIndex + 1)
}

const player: RollPlayer = reactive({
  version: currentVersion, holes, title: scoreTitle, position: playbackPosition, performance, durationSeconds: scoreDurationSeconds,
  status: playbackStatus, mode: playbackMode, bpm: playbackBpm, sourceBpm, error: playbackError, editing, stage: scoreStage, instrument, keys: keySpan,
  playPause: (opening?: Promise<boolean>) => opening ? playAfterOpening(opening, handlePlayback) : handlePlayback(),
  pause: pausePlayback, stop: stopPlayback, locate, scroll,
  play: (progress: number) => seekPlayback(currentVersion.value, playbackBpm.value, scoreDurationSeconds.value * progress),
  showPassed: (keys: Hole[]) => { passed.value = keys },
  seekMeasure: (index: number) => locate(index / currentVersion.value.measures.length),
  setTempo: (bpm: number) => handleTempoChange(normalizePlaybackBpm(bpm)), setMode: handlePlaybackMode, preview: auditionPitch,
  beginEdit: () => { if (!editing.value && props.saveScore) beginEdit() },
})
defineExpose({ player, reading, turnPage, selecting: computed(() => editing.value && !!scoreSheet.value?.selecting) })

onMounted(() => {
  window.addEventListener('keydown', handleHistoryKey)
  window.addEventListener('beforeunload', guardUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleHistoryKey)
  window.removeEventListener('beforeunload', guardUnload)
})

async function changeKey(value: number) {
  if (offset.value === value || playbackStatus.value === 'loading') return
  offset.value = value
}

watch([offset, bars, pedalIntervals, playbackBpm], (next, previous) => {
  const tempoChanged = next[3] !== previous[3]
  if (tempoChanged || (playbackMode.value === 'score' && isPlayingOrLoading(playbackStatus.value))) {
    void changePlaybackTempo(currentVersion.value, playbackBpm.value)
  }
})

async function handlePlayback(): Promise<void> {
  await togglePlayback(currentVersion.value, playbackBpm.value)
}

async function handleSeekMeasure(measureIndex: number, progress: number): Promise<void> {
  if (props.studio) return locate((measureIndex + progress) / currentVersion.value.measures.length)
  if (reading.value) return
  await seekPlayback(
    currentVersion.value,
    playbackBpm.value,
    getMeasureSeekSeconds(measureIndex, progress, playbackBpm.value),
  )
}

async function handleOverallSeek(progress: number): Promise<void> {
  if (props.studio) return locate(progress)
  await seekPlayback(
    currentVersion.value,
    playbackBpm.value,
    scoreDurationSeconds.value * progress,
  )
}

function handleTempoChange(bpm: number): void {
  practiceBpm.value = bpm === normalizePlaybackBpm(sourceBpm.value) ? null : bpm
}

async function handlePlaybackMode(mode: 'score' | 'reference'): Promise<void> {
  await setPlaybackMode(mode, currentVersion.value, playbackBpm.value)
  playbackSourceMenu.value?.removeAttribute('open')
}

async function download(format: 'score' | 'pdf'): Promise<void> {
  if (exporting.value || saving.value) return
  exportError.value = undefined
  if (editing.value && scoreSheet.value?.canSave?.() === false) return
  flushLyricField()
  exporting.value = true
  try {
    if (format === 'score') {
      await props.exportScore?.(pendingDraft.value, { transposeOffset: offset.value })
    } else {
      await downloadPdf(currentVersion.value)
    }
  } catch (cause) {
    exportError.value = asScoreError(cause, format === 'pdf' ? 'pdf' : 'export')
  } finally {
    exporting.value = false
  }
}

async function downloadPdf(version: ScoreVersion): Promise<void> {
  if (import.meta.server) return
  const lyrics = editing.value ? typingLyrics.value ?? draft.value.lyrics : null
  const printable = lyrics ? { ...version, measures: version.measures.map((measure, i) =>
    ({ ...measure, lyrics: lyrics[i] ?? measure.lyrics })) } : version
  const title = scoreTitle.value
  const tempo = sourceBpm.value
  const { exportScoreAsPdf } = await import('~/shared/ui/scorePdf')
  await exportScoreAsPdf({ version: printable, scoreTitle: title, tempo })
}
</script>

<template>
  <div
    ref="workspace"
    class="score-workspace"
    :class="{ reading, studio }"
    @pointermove="reading && showExit()"
  >
    <header v-if="!reading && !studio" class="score-toolbar">
      <slot name="navigation" :disabled="editing"><strong>{{ t('common.score') }}</strong></slot>
      <ScoreExportMenu v-if="exportScore" :disabled="saving" :busy="exporting" @select="download" />
    </header>

    <p v-if="exportError" role="alert" class="playback-error">{{ scoreErrorText(exportError, t) }}</p>
    <p v-if="editError" role="alert" class="playback-error">{{ t('errors.' + editError) }}</p>

    <dialog v-if="editing" ref="discardDialog" class="discard-dialog glass"
      aria-labelledby="discard-title" aria-describedby="discard-description" @keydown.stop>
      <h2 id="discard-title">{{ t('editor.discardConfirm') }}</h2>
      <p id="discard-description">{{ t('editor.discardHint') }}</p>
      <div>
        <button type="button" autofocus @click="discardDialog?.close()">{{ t('editor.keepEditing') }}</button>
        <button type="button" class="discard" @click="discardChanges">{{ t('editor.discard') }}</button>
      </div>
    </dialog>

    <div ref="scoreStage" class="score-stage" data-workspace-scroll @click="reading && showExit()">
      <StudioSurface v-if="!reading" as="header" class="score-controls" :class="{ 'editing-controls': editing }" data-score-controls>
        <strong v-if="editing" class="edit-mode" :class="{ reviewing: suggestions.length }">{{ t('editor.edit') }}</strong>
        <div v-if="suggestions.length" class="review-nav" role="group" :aria-label="t('editor.review')">
          <button class="tool-button icon" type="button" :aria-label="t('editor.previous')" :title="t('editor.previous')"
            :disabled="saving" @click="navigateSuggestion(-1)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          </button>
          <span aria-live="polite">{{ selectedIndex >= 0 ? (selectedIndex + 1) + ' / ' : '' }}{{ suggestions.length }}</span>
          <button class="tool-button icon" type="button" :aria-label="t('editor.next')" :title="t('editor.next')"
            :disabled="saving" @click="navigateSuggestion(1)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
        </div>
        <div class="player-controls">
          <PlaybackControls
            class="score-playback" :tone="editing ? 'neutral' : 'accent'" :status="playbackStatus" :progress="playbackPosition.progress"
            :elapsed-seconds="playbackPosition.elapsedSeconds"
            :duration-seconds="playbackPosition.totalDurationSeconds || scoreDurationSeconds"
            show-stop :stop-disabled="playbackStatus === 'idle' && playbackPosition.elapsedSeconds === 0"
            @toggle="handlePlayback" @stop="stopPlayback" @seek="handleOverallSeek"
          />

          <details
            v-if="data.referenceAudio"
            ref="playbackSourceMenu"
            class="playback-source-menu"
            :aria-label="t('playback.sourceMenu')"
          >
            <summary :aria-label="t('playback.source')">{{ playbackSourceLabel }}</summary>
            <div class="playback-source-options glass" role="menu">
              <button
                type="button"
                role="menuitemradio"
                :aria-label="t('common.score')"
                :aria-checked="playbackMode === 'score'"
                @click="handlePlaybackMode('score')"
              >
                <span aria-hidden="true">{{ playbackMode === 'score' ? '✓' : '' }}</span>
                {{ t('common.score') }}
              </button>
              <button
                type="button"
                role="menuitemradio"
                :aria-label="t('playback.piano')"
                :aria-checked="playbackMode === 'reference'"
                @click="handlePlaybackMode('reference')"
              >
                <span aria-hidden="true">{{ playbackMode === 'reference' ? '✓' : '' }}</span>
                {{ t('playback.piano') }}
              </button>
            </div>
          </details>
          <span v-else class="playback-source-label" :aria-label="t('playback.source')">{{ t('common.score') }}</span>
        </div>

        <button v-if="editing" class="tool-button replay-bar" type="button"
          :disabled="playbackStatus === 'loading'" :aria-label="t('playback.replay', { bar: focusedMeasure + 1 })" @click="replayMeasure">
          {{ replayingBar !== null && playbackStatus === 'playing' ? '■' : '▶' }} {{ t('playback.bar', { bar: focusedMeasure + 1 }) }}
        </button>
        <ScoreKeyControl :source="tonality" :model-value="offset"
          :disabled="playbackStatus === 'loading'" @update:model-value="changeKey" />

        <PlaybackTempoControl
          :model-value="playbackBpm"
          :source-bpm="sourceBpm"
          :disabled="playbackStatus === 'loading'"
          @update:model-value="handleTempoChange"
        />

        <div class="score-actions">
          <template v-if="editing">
            <button class="tool-button history" type="button" :aria-label="t('editor.undo')" :title="t('editor.undo')" :disabled="!canUndo || saving" @click="stepHistory(-1)">↶</button>
            <button class="tool-button history" type="button" :aria-label="t('editor.redo')" :title="t('editor.redo')" :disabled="!canRedo || saving" @click="stepHistory(1)">↷</button>
            <button class="tool-button" type="button" :disabled="saving" @click="cancelEdit">{{ t('common.cancel') }}</button>
            <button class="tool-button save-lyrics" type="button" :aria-label="t('common.save')" :disabled="saving" @click="saveEdit">{{ saving ? t('common.saving') : t('common.save') }}</button>
          </template>
          <template v-else>
            <button v-if="studio" class="tool-button icon mark" type="button" data-test="mark" :aria-pressed="ribbon === markedBar"
              :aria-label="t(ribbon === markedBar ? 'roll.unmark' : 'roll.mark', { bar: markedBar + 1 })" :title="t(ribbon === markedBar ? 'roll.unmark' : 'roll.mark', { bar: markedBar + 1 })"
              @click="emit('update:ribbon', ribbon === markedBar ? undefined : markedBar)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v16l-5-4-5 4z" /></svg>
            </button>
            <button v-if="props.saveScore" class="tool-button icon" type="button" :aria-label="t('score.edit')" :title="t('score.edit')" @click="beginEdit(); emit('edit')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12z" /></svg>
            </button>
            <button v-if="!covered" class="tool-button icon" type="button" :aria-label="t('score.read')" :title="t('score.readShortcut')" :disabled="playbackStatus === 'loading'" @click="enterReading">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C9.5 5 6.5 4.6 3.5 5.5v13c3-.9 6-.5 8.5 1 2.5-1.5 5.5-1.9 8.5-1v-13c-3-.9-6-.5-8.5 1zm0 0v13" /></svg>
            </button>
            <button v-if="!exportScore" class="tool-button icon export" type="button" :aria-label="t('score.pdf')" :title="t('score.pdf')" :disabled="exporting" :aria-busy="exporting" @click="download('pdf')">
              <span v-if="exporting" class="pdf-spinner" aria-hidden="true"></span>
              <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4" /></svg>
            </button>
          </template>
          <ScoreExportMenu v-if="studio && exportScore" :score-title="scoreTitle" :disabled="saving" :busy="exporting" @select="download" />
        </div>
      </StudioSurface>
      <p v-if="playbackError" class="playback-error">{{ t('errors.' + playbackError) }}</p>
      <ClientOnly>
        <PianoScore
          ref="scoreSheet"
          :title="scoreTitle"
          :tempo="sourceBpm"
          :base-version="baseVersion"
          :offset="offset"
          @edit-score="change"
          @preview-pitch="previewEditorPitch"
          :version="currentVersion"
          :playback-position="playbackPosition"
          :show-playback-position="showPlaybackPosition"
          :playing="playbackStatus === 'playing'"
          :editing-lyrics="editing"
          :lyric-history-direction="historyDirection"
          :draft-lyrics="draft.lyrics"
          :inert="saving || covered"
          :exact="studio"
          :paged="reading"
          :covered="covered"
          :holes="holes"
          :sounding="performance?.sounding"
          :practice-tempo="studio ? playbackBpm : undefined"
          :ribbon="ribbon"
          :picked="picked?.id"
          :style="sheetStyle"
          @pick-note="pickNote"
          @open-ribbon="ribbon !== undefined && player.seekMeasure(ribbon)"
          @move-ribbon="emit('update:ribbon', $event)"
          @change-lyrics="change({ lyrics: $event })"
          @typing-lyrics="typingLyrics = $event"
          @focus-measure="focusedMeasure = $event"
          @seek-measure="handleSeekMeasure"
        />
        <template #fallback>
          <p class="loading">{{ t('score.loading') }}</p>
        </template>
      </ClientOnly>
      <div v-if="reading" ref="readingNeighbors" aria-hidden="true" inert>
        <div v-for="side in ([-1, 1] as const)" :key="side" class="reading-neighbor" :data-reading-neighbor="side" :style="neighborStyle(side)" />
      </div>
      <div v-if="reading" class="reading-chrome" :class="{ idle: exitIdle }">
        <span v-if="pageCount" class="reading-page">{{ pageIndex + 1 }} / {{ pageCount }}</span>
        <button class="reading-exit glass" type="button" :aria-label="t('score.exit')" :title="t('score.exitShortcut')" @click.stop="leaveReading">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8m0-8-8 8" /></svg>
        </button>
      </div>
    </div>
    <div v-if="studio" ref="instrument" class="instrument">
      <PlaybackControls v-if="reading" :status="playbackStatus" :progress="playbackPosition.progress" :elapsed-seconds="playbackPosition.elapsedSeconds"
        :duration-seconds="playbackPosition.totalDurationSeconds || scoreDurationSeconds" @toggle="handlePlayback" @seek="handleOverallSeek" />
      <RollKeyboard v-show="!keysCovered" v-model:open="keysOpen" v-model:ahead="keysAhead" :sounding="pressed" :upcoming="upcoming" :held="picked"
        :view="keySpan" @press="playKey" />
    </div>
  </div>
</template>

<style scoped>
.discard-dialog {
  box-sizing: border-box;
  width: min(332px, calc(100% - 32px));
  padding: 22px 16px 16px;
  border: 0;
  border-radius: 24px;
  color: var(--label);
  text-align: center;
  font-family: var(--font);
}
.discard-dialog::backdrop { background: #0000004d; }
.discard-dialog h2 { margin: 0; font-size: 17px; font-weight: 600; }
.discard-dialog p { margin: 6px 0 20px; font-size: 14px; line-height: 1.4; }
.discard-dialog div { display: flex; gap: 8px; }
.discard-dialog button {
  flex: 1;
  min-height: 44px;
  border: 0;
  border-radius: 22px;
  background: var(--fill);
  color: inherit;
  font: 500 15px var(--font);
  cursor: pointer;
}
.discard-dialog .discard { color: var(--danger); background: var(--danger-bg); font-weight: 600; }
.discard-dialog button:hover { filter: brightness(.9); }
.discard-dialog button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.score-workspace {
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: transparent;
  display: flex;
  flex-direction: column;
}
.score-toolbar {
  display: flex;
  flex-shrink: 0;
  min-height: 40px;
  align-items: center;
  justify-content: space-between;
  padding: 4px 4px 14px;
}
.score-toolbar strong { font-weight: 600; }
.score-actions { display: flex; flex: none; align-items: center; gap: 2px; padding-left: 10px; border-left: 1px solid var(--separator); }
.score-actions .save-lyrics { padding: 0 14px; border-radius: 16px; background: var(--accent-fill); color: #fff; font-weight: 600; }
.score-actions .save-lyrics:not(:disabled):hover { background: var(--accent-fill-hover); }
.replay-bar { white-space: nowrap; }
.tool-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--label);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.tool-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.tool-button:not(:disabled):hover { background: var(--fill); }
.tool-button:disabled { opacity: .4; cursor: default; }
.tool-button.history { width: 32px; padding: 0; font-size: 18px; }
.tool-button.icon { width: 32px; padding: 0; }
.pdf-spinner { width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .pdf-spinner { animation: none; } }
.review-nav { display: flex; flex: none; align-items: center; background: var(--fill); border-radius: 20px; }
.review-nav span { display: flex; align-items: center; gap: 5px; font-size: 12px; font-variant-numeric: tabular-nums; }
.review-nav span::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: light-dark(#af6300, #ffb344); }
.edit-mode { color: var(--label); font-size: 13px; font-weight: 600; }
.score-controls {
  position: sticky;
  top: 12px;
  left: 12px;
  z-index: 5;
  display: flex;
  flex-shrink: 0;
  box-sizing: border-box;
  width: min(100%, 1040px);
  min-height: 56px;
  align-items: center;
  gap: 14px;
  margin: 0 auto 20px;
  padding: 10px 12px;
  border-radius: 28px;
}
.playback-source-menu summary:focus-visible,
.playback-source-options button:focus-visible,
.tool-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.player-controls {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 12px;
}
.score-playback { flex: 1; }
.playback-source-menu,
.playback-source-label {
  position: relative;
  flex-shrink: 0;
  color: var(--label);
  font-size: 13px;
  line-height: 18px;
}
.playback-source-label { padding: 0 4px; color: var(--label-2); }
.playback-source-menu summary {
  border-radius: 16px;
  padding: 7px 28px 7px 12px;
  background: var(--fill);
  cursor: pointer;
  list-style: none;
}
.playback-source-menu summary::-webkit-details-marker { display: none; }
.playback-source-menu summary::after {
  position: absolute;
  top: 12px;
  right: 13px;
  width: 5px;
  height: 5px;
  border: solid var(--label-2);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
  content: '';
}
.playback-source-menu summary:hover { background: var(--fill-2); }
.playback-source-options {
  position: absolute;
  z-index: 20;
  top: calc(100% + 8px);
  left: 50%;
  display: grid;
  width: max-content;
  min-width: 170px;
  gap: 2px;
  border-radius: 14px;
  background: var(--menu-bg);
  padding: 5px;
  transform: translateX(-50%);
}
.playback-source-options button {
  display: grid;
  height: 32px;
  grid-template-columns: 18px 1fr;
  align-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  padding: 0 10px 0 8px;
  color: var(--label);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.playback-source-options button span { color: var(--accent); font-weight: 600; }
.playback-source-options button:hover { background: var(--fill); }
.playback-error {
  margin: 0;
  border-radius: 12px;
  background: var(--danger-bg);
  color: var(--danger);
  padding: 10px 12px;
  font-size: 13px;
}
.loading { color: var(--label-2); }
.score-stage { flex: 1; min-height: 0; overflow: auto; padding: 12px 12px 24px; }
.score-stage :deep(.score-sheet) { border-radius: 4px; box-shadow: var(--paper-shadow); }
@media (max-width: 1080px) {
  .editing-controls { flex-wrap: wrap; gap: 8px; border-radius: 24px; }
  .editing-controls .edit-mode, .review-nav { order: -2; }
  .editing-controls .score-actions { order: -1; margin-left: auto; border: 0; }
  .editing-controls .player-controls { flex-basis: 100%; }
}
@media (min-width: 621px) and (max-width: 1080px) {
  /* Key sits at the left of its wrapped row, so its menu opens rightward to stay on screen. */
  .editing-controls :deep(.key-panel) { left: 0; right: auto; }
}
@media (max-width: 620px) {
  .editing-controls .edit-mode.reviewing { display: none; }
  .score-controls { left: 0; flex-wrap: wrap; gap: 8px; padding: 12px; border-radius: 24px; }
  .player-controls { display: contents; }
  .score-playback { flex-basis: 100%; }
  .editing-controls :deep(.tempo-control) { margin-left: auto; }
  .score-controls:not(.editing-controls) .score-actions { margin-left: auto; padding-left: 0; border: 0; }
  .playback-source-menu summary { padding-left: 10px; padding-right: 24px; }
  .playback-source-menu summary::after { right: 10px; }
  .playback-source-options { left: 0; transform: none; }
  .score-stage { padding: 12px 0 16px; }
}
.score-workspace.reading { position: fixed; inset: 0; z-index: 50; height: auto; background: var(--bg); }
/* The roll hangs in front of the staves and behind the keys. */
.instrument { position: relative; z-index: 43; flex: none; }
.instrument > :deep(.playback-controls) { padding: 8px 100px 8px 16px; }
.mark[aria-pressed=true] { color: #c0453c; }
.mark[aria-pressed=true] svg { fill: currentColor; }
.reading .score-stage { position: relative; overflow: hidden; padding: 0; background: #fff; touch-action: none; }
.reading-neighbor { position: absolute; transform-origin: top left; pointer-events: none; }
.reading .score-stage :deep(.score-sheet) { position: relative; min-height: 0; box-shadow: none; transform-origin: top left; }
.reading :deep(.system-progress) { display: none; }
.reading-chrome { position: fixed; top: 16px; right: 16px; z-index: 1; display: flex; align-items: center; gap: 10px; transition: opacity .3s; }
.reading-chrome.idle { opacity: 0; pointer-events: none; }
.reading-page { color: #6e6e73; font-size: 13px; font-variant-numeric: tabular-nums; }
.reading-exit { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; color: var(--label); cursor: pointer; }
.reading-exit svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
@media (pointer: coarse) { .reading-exit { width: 44px; height: 44px; } }
@media (prefers-reduced-motion: reduce) { .reading-chrome { transition: none; } }
@media (prefers-contrast: more) {
  .tool-button, .playback-source-menu summary { box-shadow: inset 0 0 0 1px var(--glass-rim); }
}
</style>

<style>
@media print {
  body * { visibility: hidden !important; }
  .score-sheet,
  .score-sheet * { visibility: visible !important; }
  .score-sheet {
    position: absolute !important;
    inset: 0 auto auto 0 !important;
    width: 100% !important;
    min-width: 0 !important;
    box-shadow: none !important;
  }
  .score-sheet .system-progress { display: none !important; }
}
</style>
