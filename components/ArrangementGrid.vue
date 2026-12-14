<script setup lang="ts">
import { analyzeScore, transposeVersion } from '~/shared/arrangement/transpose'
import ScoreExportMenu from './ScoreExportMenu.vue'
import ScoreKeyControl from './ScoreKeyControl.vue'
import StudioSurface from './StudioSurface.vue'
import type { ArrangementLevelName, ArrangementSet, ScoreLyricCue, ScoreMetadata, ScoreSuggestion, ScoreVersion } from '~/shared/arrangement/types'
import type { ReferenceAudio } from '~/shared/audio/referenceAudio'
import type { ExportScore } from '~/shared/score-library/scoreFile'
import type { SaveScore } from '~/composables/useScoreDraft'
import { applyNotation, type ScoreEdits } from '~/shared/score-library/scoreDocument'
import { getMeasureSeekSeconds } from '~/shared/audio/playbackSchedule'
import {
  DEFAULT_PLAYBACK_BPM,
  resolveInitialPlaybackBpm,
} from '~/shared/audio/playbackTempo'

const props = withDefaults(defineProps<{
  active: boolean
  arrangements: ArrangementSet | null
  chart: ScoreMetadata | null
  showVersionSwitcher?: boolean
  referenceAudio?: ReferenceAudio
  saveScore?: SaveScore
  exportScore?: ExportScore
  scoreDraft?: ScoreEdits
  sourceVersion?: ScoreVersion
  correctedSignature?: ScoreEdits['keySignature']
  transposeOffset?: number
}>(), {
  showVersionSwitcher: true,
})
const emit = defineEmits<{ draftChange: [edits: ScoreEdits | null], transpose: [offset: number] }>()

const selectedLevel = ref<ArrangementLevelName>('rich')
const workspace = ref<HTMLElement | null>(null)
const scoreStage = ref<HTMLElement | null>(null)
const playbackSourceMenu = ref<HTMLDetailsElement | null>(null)
const {
  status: playbackStatus,
  errorMessage: playbackErrorMessage,
  mode: playbackMode,
  position: playbackPosition,
  previewPitch,
  togglePlayback,
  seekPlayback,
  changePlaybackTempo,
  setPlaybackMode,
  stopPlayback,
} = usePianoPlayback(toRef(props, 'referenceAudio'))
const practiceBpm = ref<number | null>(null)
const exporting = ref(false)
const exportError = ref('')
const { editing, saving, saved, draft, error: editError, canUndo, canRedo, dirty, begin, change, step, close, finish } = useScoreDraft()
const focusedMeasure = ref(0)
const replayingBar = ref<number | null>(null)

const originalVersion = computed(() => {
  const versions = props.arrangements?.versions ?? []
  if (versions.length === 1) return versions[0]!
  return versions.find(version => version.level === selectedLevel.value) ?? null
})
const offset = ref(props.transposeOffset ?? 0)
const edits = computed(() => editing.value ? draft.value : saved.value)
const scoreTitle = computed(() => edits.value?.title ?? (props.chart?.title || 'Piano accompaniment'))
const sourceBpm = computed(() => edits.value?.tempo ?? props.chart?.tempo ?? null)
const playbackBpm = computed(() => practiceBpm.value ?? resolveInitialPlaybackBpm(sourceBpm.value))
const bars = computed(() => edits.value?.bars)
const pedalIntervals = computed(() => edits.value?.pedalIntervals)
const signature = computed(() => edits.value?.keySignature ?? props.correctedSignature)
const startBeat = computed(() => edits.value?.playbackStartBeat)
const reviewed = computed(() => edits.value?.reviewed)
const baseVersion = computed(() => {
  const source = originalVersion.value
  if (!source) return null
  if (!reviewed.value && !bars.value && !pedalIntervals.value && !signature.value && startBeat.value === undefined) return source
  return applyNotation(source, {
    reviewed: reviewed.value, bars: bars.value, keySignature: signature.value, pedalIntervals: pedalIntervals.value, playbackStartBeat: startBeat.value,
  })
})
// Reopening a saved score must not infer a new key from the user's edits.
const originalKey = computed(() => {
  const source = props.sourceVersion ?? originalVersion.value
  return source && analyzeScore(source, signature.value)
})
const tonality = computed(() => {
  if (!originalKey.value || !baseVersion.value) return null
  if (baseVersion.value === (props.sourceVersion ?? originalVersion.value)) return originalKey.value
  const { minOffset, maxOffset } = analyzeScore(baseVersion.value)
  return { ...originalKey.value, minOffset, maxOffset }
})
const currentVersion = computed(() => {
  if (!baseVersion.value || !tonality.value) return null
  const version = transposeVersion(baseVersion.value, offset.value, tonality.value)
  const lyrics = saved.value?.lyrics
  if (!lyrics || editing.value) return version
  return { ...version, measures: version.measures.map((measure, i) => ({ ...measure, lyrics: lyrics[i]! })) }
})
const scoreDurationSeconds = computed(() =>
  currentVersion.value
    ? getMeasureSeekSeconds(currentVersion.value.measures.length, 0, playbackBpm.value)
    : 0,
)
const showPlaybackPosition = computed(() =>
  playbackStatus.value !== 'idle' || playbackPosition.value.elapsedSeconds > 0,
)
const playbackSourceLabel = computed(() =>
  playbackMode.value === 'reference' ? 'Original Piano' : 'Score',
)

const levelLabels: Record<ArrangementLevelName, string> = {
  easy: 'Simple',
  rich: 'Rich',
}

watch(originalVersion, () => {
  close()
  saved.value = null
  focusedMeasure.value = 0
  offset.value = 0
  stopPlayback()
}, { flush: 'sync' })

async function replayMeasure() {
  if (replayingBar.value !== null && playbackStatus.value === 'playing') {
    stopPlayback()
    return
  }
  replayingBar.value = focusedMeasure.value
  await handleSeekMeasure(focusedMeasure.value, 0)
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
  if (!currentVersion.value) return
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
  canSave?: () => boolean
  dismissEditor?: () => void
  selectedSuggestion?: string
  openSuggestion: (issue: ScoreSuggestion) => void
}>()
const suggestions = computed(() => editing.value ? currentVersion.value?.suggestions ?? [] : [])
const selectedIndex = computed(() => suggestions.value.findIndex(s => s.id === scoreSheet.value?.selectedSuggestion))

function navigateSuggestion(direction: 1 | -1) {
  flushLyricField()
  // A resolved suggestion has disappeared. Use its original place to resume in either direction.
  const order = originalVersion.value?.suggestions ?? []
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
const { reading, exitIdle, pageIndex, pageCount, sheetStyle, neighborStyle, enter: enterReading, leave: leaveReading, showExit } = useReadingMode({
  root: workspace,
  stage: scoreStage,
  neighbors: readingNeighbors,
  canEnter: () => !editing.value && playbackStatus.value !== 'loading',
  beforeEnter: () => { if (playbackStatus.value === 'playing') void handlePlayback() },
})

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
  if (!currentVersion.value) return
  if (tempoChanged || (playbackMode.value === 'score' && playbackStatus.value === 'playing')) {
    void changePlaybackTempo(currentVersion.value, playbackBpm.value)
  }
})
watch(
  () => props.active,
  async (active) => {
    if (!active) {
      return
    }

    await nextTick()
    scoreStage.value?.scrollTo({ top: 0, left: 0 })
  },
)

async function handlePlayback(): Promise<void> {
  if (currentVersion.value) {
    await togglePlayback(currentVersion.value, playbackBpm.value)
  }
}

async function handleSeekMeasure(measureIndex: number, progress: number): Promise<void> {
  if (currentVersion.value && !reading.value) {
    await seekPlayback(
      currentVersion.value,
      playbackBpm.value,
      getMeasureSeekSeconds(measureIndex, progress, playbackBpm.value),
    )
  }
}

async function handleOverallSeek(progress: number): Promise<void> {
  if (!currentVersion.value) {
    return
  }

  await seekPlayback(
    currentVersion.value,
    playbackBpm.value,
    scoreDurationSeconds.value * progress,
  )
}

function handleTempoChange(bpm: number): void {
  if (bpm !== playbackBpm.value) practiceBpm.value = bpm
}

async function handlePlaybackMode(mode: 'score' | 'reference'): Promise<void> {
  if (currentVersion.value) {
    await setPlaybackMode(mode, currentVersion.value, playbackBpm.value)
    playbackSourceMenu.value?.removeAttribute('open')
  }
}

async function download(format: 'score' | 'pdf'): Promise<void> {
  if (exporting.value || saving.value || !currentVersion.value) return
  exportError.value = ''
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
    exportError.value = format === 'pdf' ? 'PDF export failed. Please try again.'
      : cause instanceof Error ? cause.message : 'Could not export the score.'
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
  const tempo = sourceBpm.value ?? DEFAULT_PLAYBACK_BPM
  const { exportScoreAsPdf } = await import('~/shared/ui/scorePdf')
  await exportScoreAsPdf({ version: printable, scoreTitle: title, tempo })
}
</script>

<template>
  <div
    ref="workspace"
    class="score-workspace"
    :class="{
      ready: props.arrangements
        && currentVersion
        && props.arrangements.blockingIssues.length === 0,
      reading,
    }"
    @pointermove="reading && showExit()"
  >
    <div v-if="props.arrangements?.blockingIssues.length" class="blocking">
      <p v-for="issue in props.arrangements.blockingIssues" :key="issue">{{ issue }}</p>
    </div>

    <template v-else-if="props.arrangements && currentVersion">
      <header v-if="!reading" class="score-toolbar">
        <slot name="navigation" :disabled="editing"><strong>Score</strong></slot>
        <ScoreExportMenu v-if="exportScore" :disabled="saving" :busy="exporting" @select="download" />
      </header>

      <p v-if="exportError" role="alert" class="playback-error">{{ exportError }}</p>
      <p v-if="editError" role="alert" class="playback-error">{{ editError }}</p>

      <dialog v-if="editing" ref="discardDialog" class="discard-dialog glass"
        aria-labelledby="discard-title" aria-describedby="discard-description" @keydown.stop>
        <h2 id="discard-title">Discard changes?</h2>
        <p id="discard-description">Your unsaved changes will be lost.</p>
        <div>
          <button type="button" autofocus @click="discardDialog?.close()">Keep Editing</button>
          <button type="button" class="discard" @click="discardChanges">Discard</button>
        </div>
      </dialog>

      <div ref="scoreStage" class="score-stage" data-workspace-scroll @click="reading && showExit()">
        <StudioSurface v-if="!reading" as="header" class="score-controls" :class="{ 'editing-controls': editing }" data-score-controls>
          <strong v-if="editing" class="edit-mode" :class="{ reviewing: suggestions.length }">Edit</strong>
          <div v-if="suggestions.length" class="review-nav" role="group" aria-label="Review suggestions">
            <button class="tool-button icon" type="button" aria-label="Previous suggestion" title="Previous suggestion"
              :disabled="saving" @click="navigateSuggestion(-1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
            </button>
            <span aria-live="polite">{{ selectedIndex >= 0 ? (selectedIndex + 1) + ' / ' : '' }}{{ suggestions.length }}</span>
            <button class="tool-button icon" type="button" aria-label="Next suggestion" title="Next suggestion"
              :disabled="saving" @click="navigateSuggestion(1)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </button>
          </div>
          <div class="player-controls">
            <PlaybackControls
              class="score-playback" :status="playbackStatus" :progress="playbackPosition.progress"
              :elapsed-seconds="playbackPosition.elapsedSeconds"
              :duration-seconds="playbackPosition.totalDurationSeconds || scoreDurationSeconds"
              show-stop :stop-disabled="playbackStatus === 'idle' && playbackPosition.elapsedSeconds === 0"
              @toggle="handlePlayback" @stop="stopPlayback" @seek="handleOverallSeek"
            />

            <details
              v-if="props.referenceAudio"
              ref="playbackSourceMenu"
              class="playback-source-menu"
              aria-label="Playback source menu"
            >
              <summary aria-label="Playback source">{{ playbackSourceLabel }}</summary>
              <div class="playback-source-options glass" role="menu">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-label="Score"
                  :aria-checked="playbackMode === 'score'"
                  @click="handlePlaybackMode('score')"
                >
                  <span aria-hidden="true">{{ playbackMode === 'score' ? '✓' : '' }}</span>
                  Score
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-label="Original Piano"
                  :aria-checked="playbackMode === 'reference'"
                  @click="handlePlaybackMode('reference')"
                >
                  <span aria-hidden="true">{{ playbackMode === 'reference' ? '✓' : '' }}</span>
                  Original Piano
                </button>
              </div>
            </details>
            <span v-else class="playback-source-label" aria-label="Playback source">Score</span>
          </div>

          <button v-if="editing" class="tool-button replay-bar" type="button"
            :disabled="playbackStatus === 'loading'" :aria-label="`Replay bar ${focusedMeasure + 1}`" @click="replayMeasure">
            {{ replayingBar !== null && playbackStatus === 'playing' ? '■' : '▶' }} Bar {{ focusedMeasure + 1 }}
          </button>
          <ScoreKeyControl v-if="tonality" :source="tonality" :model-value="offset"
            :disabled="playbackStatus === 'loading'" @update:model-value="changeKey" />

          <PlaybackTempoControl
            :model-value="playbackBpm"
            :source-bpm="sourceBpm"
            :disabled="playbackStatus === 'loading'"
            @update:model-value="handleTempoChange"
          />

          <div class="score-actions">
            <template v-if="editing">
              <button class="tool-button history" type="button" aria-label="Undo" title="Undo" :disabled="!canUndo || saving" @click="stepHistory(-1)">↶</button>
              <button class="tool-button history" type="button" aria-label="Redo" title="Redo" :disabled="!canRedo || saving" @click="stepHistory(1)">↷</button>
              <button class="tool-button" type="button" :disabled="saving" @click="cancelEdit">Cancel</button>
              <button class="tool-button save-lyrics" type="button" aria-label="Save" :disabled="saving" @click="saveEdit">{{ saving ? 'Saving…' : 'Save' }}</button>
            </template>
            <template v-else>
              <button v-if="props.saveScore" class="tool-button icon" type="button" aria-label="Edit score" title="Edit score" @click="beginEdit">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12z" /></svg>
              </button>
              <button class="tool-button icon" type="button" aria-label="Reading mode" title="Reading mode (F)" :disabled="playbackStatus === 'loading'" @click="enterReading">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C9.5 5 6.5 4.6 3.5 5.5v13c3-.9 6-.5 8.5 1 2.5-1.5 5.5-1.9 8.5-1v-13c-3-.9-6-.5-8.5 1zm0 0v13" /></svg>
              </button>
              <button v-if="!exportScore" class="tool-button icon export" type="button" aria-label="Export score as PDF" title="Export score as PDF" :disabled="exporting" :aria-busy="exporting" @click="download('pdf')">
                <span v-if="exporting" class="pdf-spinner" aria-hidden="true"></span>
                <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4" /></svg>
              </button>
            </template>
          </div>

          <div
            v-if="props.showVersionSwitcher"
            class="version-switcher"
            aria-label="Arrangement versions"
          >
            <button
              v-for="version in props.arrangements.versions"
              :key="version.level"
              type="button"
              :class="{ active: selectedLevel === version.level }"
              @click="selectedLevel = version.level"
            >
              {{ levelLabels[version.level] }}
            </button>
          </div>
        </StudioSurface>
        <p v-if="playbackErrorMessage" class="playback-error">{{ playbackErrorMessage }}</p>
        <ClientOnly>
          <PianoScore
            ref="scoreSheet"
            :title="scoreTitle"
            :tempo="sourceBpm ?? DEFAULT_PLAYBACK_BPM"
            :base-version="baseVersion ?? undefined"
            :offset="offset"
            @edit-score="change"
            @preview-pitch="previewPitch"
            :version="currentVersion"
            :playback-position="playbackPosition"
            :show-playback-position="showPlaybackPosition"
            :playing="playbackStatus === 'playing'"
            :editing-lyrics="editing"
            :lyric-history-direction="historyDirection"
            :draft-lyrics="draft.lyrics"
            :inert="saving"
            :style="sheetStyle"
            @change-lyrics="change({ lyrics: $event })"
            @typing-lyrics="typingLyrics = $event"
            @focus-measure="focusedMeasure = $event"
            @seek-measure="handleSeekMeasure"
          />
          <template #fallback>
            <p class="loading">Loading score...</p>
          </template>
        </ClientOnly>
        <div v-if="reading" ref="readingNeighbors" aria-hidden="true" inert>
          <div v-for="side in ([-1, 1] as const)" :key="side" class="reading-neighbor" :data-reading-neighbor="side" :style="neighborStyle(side)" />
        </div>
        <div v-if="reading" class="reading-chrome" :class="{ idle: exitIdle }">
          <span v-if="pageCount" class="reading-page">{{ pageIndex + 1 }} / {{ pageCount }}</span>
          <button class="reading-exit glass" type="button" aria-label="Exit reading mode" title="Exit reading mode (Esc)" @click.stop="leaveReading">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8m0-8-8 8" /></svg>
          </button>
        </div>
      </div>
    </template>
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
}
.score-workspace.ready {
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
.editing-controls :deep(.transport .play) { background: var(--fill); color: var(--label); }
.editing-controls :deep(.transport .play:not(:disabled):hover) { background: var(--fill-2); }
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
.version-switcher {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 16px;
  background: var(--fill);
}
.version-switcher button {
  height: 28px;
  border: 0;
  border-radius: 14px;
  padding: 0 12px;
  background: transparent;
  color: var(--label-2);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.version-switcher button.active { background: var(--card); color: var(--label); box-shadow: 0 1px 3px #00000024; }
.version-switcher button:focus-visible,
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
.blocking,
.playback-error {
  margin: 0;
  border-radius: 12px;
  background: var(--danger-bg);
  color: var(--danger);
  padding: 10px 12px;
  font-size: 13px;
}
.blocking p { margin: 0; }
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
  .version-switcher { flex-basis: 100%; }
  .score-stage { padding: 12px 0 16px; }
}
.score-workspace.reading { position: fixed; inset: 0; z-index: 50; height: auto; background: var(--bg); }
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
