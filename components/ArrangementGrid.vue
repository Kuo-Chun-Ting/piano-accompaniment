<script setup lang="ts">
import { analyzeScore, transposeVersion } from '~/shared/arrangement/transpose'
import ScoreKeyControl from './ScoreKeyControl.vue'
import StudioSurface from './StudioSurface.vue'
import type { ArrangementLevelName, ArrangementSet, ScoreMetadata } from '~/shared/arrangement/types'
import type { ReferenceAudio } from '~/shared/audio/referenceAudio'
import type { SaveLyrics } from '~/composables/useLyricDraft'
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
  saveLyrics?: SaveLyrics
}>(), {
  showVersionSwitcher: true,
})

const selectedLevel = ref<ArrangementLevelName>('rich')
const scoreStage = ref<HTMLElement | null>(null)
const playbackSourceMenu = ref<HTMLDetailsElement | null>(null)
const {
  status: playbackStatus,
  errorMessage: playbackErrorMessage,
  mode: playbackMode,
  position: playbackPosition,
  togglePlayback,
  seekPlayback,
  changePlaybackTempo,
  setPlaybackMode,
  stopPlayback,
} = usePianoPlayback(toRef(props, 'referenceAudio'))
const playbackBpm = ref(DEFAULT_PLAYBACK_BPM)
const exportingPdf = ref(false)
const pdfError = ref('')
const { editing, saving, saved, draft, error: lyricError, canUndo, canRedo, dirty, begin, change, step, close, finish } = useLyricDraft()
const focusedMeasure = ref(0)
const replayingBar = ref<number | null>(null)

const originalVersion = computed(() =>
  props.arrangements?.versions.find(version => version.level === selectedLevel.value) || null,
)
const offset = ref(0)
const tonality = computed(() => originalVersion.value && analyzeScore(originalVersion.value))
const transposed = computed(() => originalVersion.value && tonality.value
  && transposeVersion(originalVersion.value, offset.value, tonality.value))
const currentVersion = computed(() => {
  const version = transposed.value
  const lyrics = saved.value
  if (!version || !lyrics) return version
  return { ...version, measures: version.measures.map((measure, i) => ({ ...measure, lyrics: lyrics[i]! })) }
})
const sourceBpm = computed(() => props.chart?.tempo ?? null)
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

function beginEdit() {
  if (!currentVersion.value) return
  focusedMeasure.value = showPlaybackPosition.value ? playbackPosition.value.measureIndex : 0
  begin(currentVersion.value.measures.map(measure => measure.lyrics))
}

function flushLyricField() {
  const field = document.activeElement
  if (field instanceof HTMLElement && field.matches('.score-lyric-editor [role="textbox"]')) field.blur()
}

function cancelEdit() {
  flushLyricField()
  if (!dirty.value || window.confirm('Discard your lyric changes?')) close()
}

function saveEdit() {
  flushLyricField()
  if (props.saveLyrics) void finish(props.saveLyrics)
}

const historyDirection = ref<-1 | 1>(-1)
function stepHistory(direction: -1 | 1) {
  historyDirection.value = direction
  step(direction)
}

function handleHistoryKey(event: KeyboardEvent) {
  if (!editing.value || saving.value || event.isComposing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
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
  if (playbackMode.value === 'score' && playbackStatus.value === 'playing' && currentVersion.value) {
    await changePlaybackTempo(currentVersion.value, playbackBpm.value)
  }
}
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
watch(
  () => props.chart,
  chart => {
    playbackBpm.value = resolveInitialPlaybackBpm(chart?.tempo ?? null)
  },
  { immediate: true },
)

async function handlePlayback(): Promise<void> {
  if (currentVersion.value) {
    await togglePlayback(currentVersion.value, playbackBpm.value)
  }
}

async function handleSeekMeasure(measureIndex: number, progress: number): Promise<void> {
  if (currentVersion.value) {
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

async function handleTempoChange(bpm: number): Promise<void> {
  if (bpm === playbackBpm.value) {
    return
  }

  playbackBpm.value = bpm
  if (currentVersion.value) {
    await changePlaybackTempo(currentVersion.value, bpm)
  }
}

async function handlePlaybackMode(mode: 'score' | 'reference'): Promise<void> {
  if (currentVersion.value) {
    await setPlaybackMode(mode, currentVersion.value, playbackBpm.value)
    playbackSourceMenu.value?.removeAttribute('open')
  }
}

async function handleExportPdf(): Promise<void> {
  if (import.meta.server || exportingPdf.value || !currentVersion.value) return
  const version = currentVersion.value
  const scoreTitle = props.chart?.title || 'Piano accompaniment'
  const tempo = playbackBpm.value
  exportingPdf.value = true
  pdfError.value = ''
  try {
    const { exportScoreAsPdf } = await import('~/shared/ui/scorePdf')
    await exportScoreAsPdf({ version, scoreTitle, tempo })
  } catch (error) {
    console.error('PDF export failed', error)
    pdfError.value = 'PDF export failed. Please try again.'
  } finally {
    exportingPdf.value = false
  }
}
</script>

<template>
  <div
    class="score-workspace"
    :class="{
      ready: props.arrangements
        && currentVersion
        && props.arrangements.blockingIssues.length === 0,
    }"
  >
    <div v-if="props.arrangements?.blockingIssues.length" class="blocking">
      <p v-for="issue in props.arrangements.blockingIssues" :key="issue">{{ issue }}</p>
    </div>

    <template v-else-if="props.arrangements && currentVersion">
      <header class="score-toolbar">
        <slot name="navigation" :disabled="editing"><strong>Score</strong></slot>
      </header>

      <p v-if="pdfError" role="alert" class="playback-error">{{ pdfError }}</p>
      <p v-if="lyricError" role="alert" class="playback-error">{{ lyricError }}</p>

      <div ref="scoreStage" class="score-stage" data-workspace-scroll>
        <StudioSurface as="header" class="score-controls" :class="{ 'editing-controls': editing }" data-score-controls>
          <strong v-if="editing" class="edit-mode">Lyrics</strong>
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
              <div class="playback-source-options" role="menu">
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
          <ScoreKeyControl v-if="tonality && !editing" :source="tonality" :model-value="offset"
            :disabled="playbackStatus === 'loading'" @update:model-value="changeKey" />

          <PlaybackTempoControl
            :model-value="playbackBpm"
            :source-bpm="sourceBpm"
            :disabled="playbackStatus === 'loading'"
            @update:model-value="handleTempoChange"
          />

          <div class="score-actions">
            <template v-if="editing">
              <button class="tool-button history" type="button" aria-label="Undo lyric edit" title="Undo" :disabled="!canUndo || saving" @click="stepHistory(-1)">↶</button>
              <button class="tool-button history" type="button" aria-label="Redo lyric edit" title="Redo" :disabled="!canRedo || saving" @click="stepHistory(1)">↷</button>
              <button class="tool-button" type="button" :disabled="saving" @click="cancelEdit">Cancel</button>
              <button class="tool-button save-lyrics" type="button" aria-label="Save lyrics" :disabled="saving" @click="saveEdit">{{ saving ? 'Saving…' : 'Save' }}</button>
            </template>
            <template v-else>
              <button v-if="props.saveLyrics" class="tool-button" type="button" aria-label="Edit lyrics" title="Edit lyrics" @click="beginEdit">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12z" /></svg>
                Lyrics
              </button>
              <button class="tool-button export" type="button" aria-label="Export score as PDF" title="Export score as PDF" :disabled="exportingPdf" :aria-busy="exportingPdf" @click="handleExportPdf">
                <span v-if="exportingPdf" class="pdf-spinner" aria-hidden="true"></span>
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
            :title="props.chart?.title || 'Piano accompaniment'"
            :tempo="playbackBpm"
            :version="currentVersion"
            :playback-position="playbackPosition"
            :show-playback-position="showPlaybackPosition"
            :playing="playbackStatus === 'playing'"
            :editing-lyrics="editing"
            :lyric-history-direction="historyDirection"
            :draft-lyrics="draft"
            :inert="saving"
            @change-lyrics="change"
            @focus-measure="focusedMeasure = $event"
            @seek-measure="handleSeekMeasure"
          />
          <template #fallback>
            <p class="loading">Loading score...</p>
          </template>
        </ClientOnly>
      </div>
    </template>
  </div>
</template>

<style scoped>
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
  padding: 0 0 14px;
}
.score-toolbar strong { font-weight: 620; }
.score-actions { display: flex; flex: none; align-items: center; gap: 2px; padding-left: 8px; border-left: 1px solid #d4d4d8; }
.score-actions .save-lyrics { background: #27272a; color: white; }
.score-actions .save-lyrics:not(:disabled):hover { background: #37373a; }
.replay-bar { white-space: nowrap; }
.tool-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #1d1d1f;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.tool-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.tool-button:not(:disabled):hover { background: #0000000b; }
.tool-button:disabled { opacity: .4; cursor: default; }
.tool-button.history { width: 32px; font-size: 18px; }
.tool-button.export { width: 36px; }
.pdf-spinner { width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .pdf-spinner { animation: none; } }
.score-controls.editing-controls { outline: 1px solid #1269b2; }
.edit-mode { color: #145c9e; font-size: 13px; }
.score-controls {
  position: sticky;
  top: 12px;
  left: 12px;
  z-index: 5;
  display: flex;
  flex-shrink: 0;
  box-sizing: border-box;
  width: min(100%, 1040px);
  min-height: 58px;
  align-items: center;
  gap: 16px;
  margin: 0 auto 20px;
  padding: 12px 18px;
}
.version-switcher {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 7px;
  background: #e7e7ea;
}
.version-switcher button {
  height: 30px;
  border: 0;
  border-radius: 6px;
  padding: 0 12px;
  background: transparent;
  color: #636366;
  font: inherit;
  font-size: .74rem;
  font-weight: 600;
  cursor: pointer;
}
.version-switcher button.active { background: #fff; color: #1d1d1f; box-shadow: 0 1px 3px rgba(0, 0, 0, .14); }
.version-switcher button:focus-visible,
.playback-source-menu summary:focus-visible,
.playback-source-options button:focus-visible,
.tool-button:focus-visible {
  outline: 2px solid #007aff;
  outline-offset: 2px;
}
.player-controls {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 16px;
}
.score-playback { flex: 1; }
.playback-source-menu,
.playback-source-label {
  position: relative;
  flex-shrink: 0;
  color: #3a3a3c;
  font-size: 12px;
  line-height: 18px;
}
.playback-source-menu summary {
  border: 1px solid #00000010;
  border-radius: 8px;
  padding: 6px 28px 6px 10px;
  background: #ffffff80;
  cursor: pointer;
  list-style: none;
}
.playback-source-menu summary::-webkit-details-marker { display: none; }
.playback-source-menu summary::after {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 5px;
  height: 5px;
  border: solid currentColor;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
  content: '';
}
.playback-source-menu summary:hover { background: rgba(0,0,0,.055); color: #1d1d1f; }
.playback-source-options {
  position: absolute;
  z-index: 20;
  top: calc(100% + 5px);
  left: 50%;
  display: grid;
  width: max-content;
  min-width: 150px;
  gap: 2px;
  border: 1px solid rgba(0,0,0,.1);
  border-radius: 9px;
  background: rgba(250,250,252,.98);
  padding: 4px;
  box-shadow: 0 8px 24px rgba(0,0,0,.16);
  transform: translateX(-50%);
}
.playback-source-options button {
  display: grid;
  height: 30px;
  grid-template-columns: 16px 1fr;
  align-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  padding: 0 10px 0 6px;
  color: #1d1d1f;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.playback-source-options button:hover { background: #e8e8ed; }
.blocking,
.playback-error {
  margin: 0;
  border-radius: 9px;
  background: #fff0ed;
  color: #b23c2f;
  padding: 10px 12px;
  font-size: .8rem;
}
.blocking p { margin: 0; }
.loading { color: #6e6e73; }
.score-stage { flex: 1; min-height: 0; overflow: auto; padding: 12px 12px 24px; }
.score-stage :deep(.score-sheet) { box-shadow: 0 2px 16px #00000008; }
@media (max-width: 860px) {
  .editing-controls { flex-wrap: wrap; gap: 8px; }
  .editing-controls .edit-mode { order: -2; }
  .editing-controls .score-actions { order: -1; margin-left: auto; border: 0; }
  .editing-controls .player-controls { flex-basis: 100%; }
}
@media (min-width: 621px) and (max-width: 860px) {
  .editing-controls { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; }
  .editing-controls .score-actions { grid-column: 2 / -1; }
  .editing-controls .player-controls { grid-column: span 2; }
}
@media (max-width: 620px) {
  .score-controls { left: 0; flex-wrap: wrap; gap: 10px; padding: 12px; }
  .player-controls { display: contents; }
  .score-playback { flex-basis: 100%; }
  .editing-controls :deep(.tempo-control) { margin-left: auto; }
  .score-controls:not(.editing-controls) .score-actions { margin-left: auto; }
  .playback-source-options { left: 0; transform: none; }
  .version-switcher { flex-basis: 100%; }
  .score-stage { padding: 12px 0 16px; }
}
@media (prefers-reduced-transparency: reduce) {
  .playback-source-menu summary { background: #fff; }
}
@media (prefers-contrast: more) {
  .tool-button, .playback-source-menu summary { border-color: #636368; background: #fff; }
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
