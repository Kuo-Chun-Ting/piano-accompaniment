<script setup lang="ts">
import { isPlayingOrLoading } from '~/shared/audio/playbackStatus'
import { useI18n } from 'vue-i18n'
import { readHoles } from '~/shared/roll/rollNotes'
import type { StudioGrid } from '~/composables/useStudioShortcuts'
import type { RollPlayer } from '~/shared/roll/rollPlayer'
import { readStrip, type Strip } from '~/shared/roll/rollShelf'
import type { ScoreData } from '~/shared/schemas/scoreData'
import { toScoreData, type ScoreDocumentSummary, type ScoreEdits } from '~/shared/score-library/scoreDocument'
import { createExampleId, scoreExamples, type ScoreExample } from '~/shared/score-library/scoreExamples'
import { scoreErrorText } from '~/shared/ui/scoreErrorText'
import { readScoreIdFromUrl, writeScoreIdToUrl } from '~/shared/ui/scoreUrl'
import type StudioRoom from './StudioRoom.vue'
import RollIntake from './RollIntake.vue'
import RollShelf from './RollShelf.vue'
import RollStage from './RollStage.vue'

const { t } = useI18n()
/** The stand holds the second example at first, with the others beside the piano. */
const FIRST_EXAMPLE = scoreExamples[1]
/** Remembers that the user put a running job aside, so a reload does not bring it back up. */
const ASIDE_KEY = 'studio-job-aside'

const library = useScoreLibrary()
const { scores, opened, persistent } = library
const { confirmation, progress, error: transferError, prepareImport, prepareExport, confirm, exportCard } = useScoreTransfers(library)
const { places, firstVisit, load: loadPlaces, stand: standBook, arrange, rest, mark, forget } = useRollPlaces()
const shelfOpen = ref(false)
const intakeOpen = ref(false)
const intake = useRollIntake(library, { shown: () => intakeOpen.value, finished: onFinished })
const { clipping, recording, transcription } = intake

const canvas = ref<HTMLCanvasElement>()
const machine = useRollMachine(canvas)
const grid = ref<StudioGrid>()
const roomControls = ref<InstanceType<typeof StudioRoom>>()
const player = computed(() => grid.value?.player)
const shelf = ref<{ focusSearch: () => void, focus: () => void }>()
/** The visit has its starting place. Until then the address may still name a linked song. */
const started = ref(false)
const inRoom = ref(true)
const surface = ref<'score' | 'roll'>('score')
/** Editing began on the roll, so it ends there. */
let backToRoll = false
const finishedSong = shallowRef<{ id: string, title: string }>()
const seedFailed = ref(false)
const dragging = ref(false)

const currentId = computed(() => opened.value?.document.id)
const ribbon = computed(() => currentId.value ? places.value.ribbons[currentId.value] : undefined)
const sheetOpen = computed(() => shelfOpen.value || intakeOpen.value)
const covered = computed(() => inRoom.value || sheetOpen.value || surface.value === 'roll')
const problem = computed(() => transferError.value ? scoreErrorText(transferError.value, t) : seedFailed.value ? t('errors.open') : '')
const title = computed(() => player.value?.title ?? opened.value?.document.title ?? '')
const books = computed(() => places.value.slots.map(id => scores.value.find(score => score.id === id) ?? null))
type RoomProps = Partial<Pick<RollPlayer, 'version' | 'holes' | 'position' | 'performance' | 'durationSeconds' | 'status' | 'mode' | 'bpm' | 'sourceBpm' | 'error'>>
  & { id?: string, data?: ScoreData, title: string, books: (ScoreDocumentSummary | null)[], ribbon?: number }
/** Out of sight the room keeps its last picture. It catches up when the user returns or the book changes. */
const room = computed<RoomProps>(previous => {
  if (previous && !inRoom.value && previous.id === currentId.value) return previous
  const { version, holes, position, performance, durationSeconds, status, mode, bpm, sourceBpm, error }: Partial<RollPlayer> = player.value ?? {}
  return {
    id: currentId.value, data: opened.value?.data, title: title.value, books: books.value, ribbon: ribbon.value,
    version, holes, position, performance, durationSeconds, status, mode, bpm, sourceBpm, error: error || undefined,
  }
})
useHead({ title: () => title.value || 'Piano Accompaniment Studio', bodyAttrs: { class: 'roll-body' } })
defineExpose({ inRoom, transcription, showRoom, openShelf, openIntake, openScore: (mode: 'read' | 'edit' = 'read') => enter(mode) })

// Opening a song always builds a fresh score view. Saving keeps the one in use.
const openings = ref(0)
watch(() => opened.value?.data, () => { openings.value++ }, { flush: 'sync' })
// Shared links and reloads open the score. The room keeps a plain address.
watch([inRoom, opened, intakeOpen], syncUrl, { flush: 'post' })
function syncUrl(): void {
  if (started.value) writeScoreIdToUrl(inRoom.value ? undefined : currentId.value)
}

onMounted(() => {
  window.addEventListener('keydown', guardKeys, true)
  window.addEventListener('keydown', escape)
  void load()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', guardKeys, true)
  window.removeEventListener('keydown', escape)
})

async function load(): Promise<void> {
  await library.refresh()
  loadPlaces()
  const linked = readScoreIdFromUrl()
  const waiting = intake.connect() || intake.restoreNotice()
  if (waiting) intakeOpen.value = sessionStorage.getItem(ASIDE_KEY) !== 'yes'
  if (firstVisit.value && !scores.value.length) layOutExamples()
  if (linked && await hang(linked)) inRoom.value = false
  else {
    const last = places.value.current ?? (firstVisit.value ? scores.value[0]?.id : undefined)
    if (last) await hang(last)
  }
  started.value = true
  syncUrl()
  await bringExamples()
}

/** A new room is not empty. The places are named before the files arrive, so a visit that is cut short goes on next time. */
function layOutExamples(): void {
  arrange([...scoreExamples.filter(example => example !== FIRST_EXAMPLE).map(example => createExampleId(example.slug)), null])
  standBook(createExampleId(FIRST_EXAMPLE.slug))
}
/** Brings the examples that have a place but have not arrived. Moving or deleting a book clears its place, so nothing puts it back. */
async function bringExamples(): Promise<void> {
  const { current, slots } = places.value
  const missing = scoreExamples.filter(({ slug }) => {
    const id = createExampleId(slug)
    return [current, ...slots].includes(id) && !scores.value.some(score => score.id === id)
  })
  const first = missing.find(({ slug }) => createExampleId(slug) === current)
  try {
    if (first) {
      await library.addExample(first)
      await library.refresh()
      if (!opened.value) await hang(createExampleId(first.slug))
    }
    const rest = missing.filter(example => example !== first)
    if (!rest.length) return
    await Promise.all(rest.map(example => library.addExample(example)))
    await library.refresh()
  } catch {
    seedFailed.value = true
  }
}

let storedDraft = ''
async function hang(id: string): Promise<boolean> {
  const found = await library.open(id)
  if (found) {
    storedDraft = JSON.stringify(opened.value?.document.draft ?? null)
    standBook(id)
  }
  await nextTick()
  return found
}

let latest = 0
/** Puts a book on the stand. The old song stops, and the new one waits to be played. */
async function stand(id: string): Promise<boolean> {
  const request = ++latest
  if (finishedSong.value?.id === id) finishedSong.value = undefined
  if (id === currentId.value) return true
  player.value?.pause()
  await nextTick()
  const winding = Boolean(opened.value) && !inRoom.value && surface.value === 'roll'
  if (winding) await machine.windAway()
  if (request !== latest) return false
  const found = await hang(id)
  // Another tab may have deleted the song.
  if (!found) await library.refresh()
  if (winding) machine.windIn()
  return found && request === latest
}

function enter(mode: 'read' | 'edit'): void {
  if (!opened.value) return
  shelfOpen.value = false
  closeIntake()
  if (inRoom.value || mode === 'edit') surface.value = 'score'
  inRoom.value = false
  backToRoll = false
  if (mode === 'edit') player.value?.beginEdit()
}
function showRoom(): void {
  inRoom.value = true
}

async function select(id: string): Promise<void> {
  if (await stand(id)) shelfOpen.value = false
}
async function play(id: string): Promise<void> {
  if (!await stand(id)) return
  shelfOpen.value = false
  const current = player.value
  if (current && !isPlayingOrLoading(current.status)) await current.playPause()
}
async function open(id: string, mode: 'read' | 'edit'): Promise<void> {
  if (await stand(id)) enter(mode)
}
async function openExample(example: ScoreExample): Promise<void> {
  seedFailed.value = false
  try {
    await library.addExample(example)
    await library.refresh()
    await select(createExampleId(example.slug))
  } catch {
    seedFailed.value = true
  }
}

function openShelf(): void {
  if (recording.value) return
  closeIntake()
  finishedSong.value = undefined
  shelfOpen.value = true
}
function closeShelf(): void {
  shelfOpen.value = false
  transferError.value = undefined
}
function openIntake(): void {
  shelfOpen.value = false
  intake.clearMessage()
  sessionStorage.removeItem(ASIDE_KEY)
  intakeOpen.value = true
}
function closeIntake(): void {
  if (!intakeOpen.value || recording.value) return
  if (transcription.value) sessionStorage.setItem(ASIDE_KEY, 'yes')
  clipping.value = false
  intakeOpen.value = false
}

let pressed: Element | null = null
const { volume, feedback, handle: handlePlaybackKey } = useStudioShortcuts({
  grid, room: roomControls, inRoom, sheetOpen, pressed: () => pressed,
})
function rememberPress(event: PointerEvent): void {
  pressed = event.target as Element
}
/** A drag that ends outside also counts as a click there, but it was not meant to close anything. */
function beganHere(event: MouseEvent): boolean {
  return pressed === event.target
}
/** The button that opened the shelf or the cloth. It gets the focus back. */
let entrance: HTMLElement | null | undefined
watch(sheetOpen, async open => {
  if (open) {
    const focused = document.activeElement as HTMLElement | null
    const button = pressed?.closest('button')
    // Safari does not focus a button that is touched. It focuses what lies around it.
    entrance = button && focused?.contains(button) ? button : focused
  }
  await nextTick()
  if (!open) entrance?.focus({ preventScroll: true })
})
watch(shelfOpen, async open => {
  await nextTick()
  if (open) shelf.value?.focus()
})

function onFinished(id: string, watched: boolean): void {
  sessionStorage.removeItem(ASIDE_KEY)
  if (watched) {
    intakeOpen.value = false
    surface.value = 'score'
    void open(id, 'read')
    return
  }
  const song = scores.value.find(score => score.id === id)
  if (song) finishedSong.value = { id, title: song.title }
}

async function rename(id: string, name: string): Promise<void> {
  await library.rename(id, name)
  if (id === currentId.value) await hang(id)
}

async function remove(id: string): Promise<void> {
  if (id === currentId.value) {
    latest++
    player.value?.pause()
    await nextTick()
    library.close()
    inRoom.value = true
  }
  await library.remove(id)
  forget(id)
}

// Opening a song with a draft reports the same draft again, which must not count as a change.
async function saveDraft(edits: ScoreEdits | null): Promise<void> {
  const next = JSON.stringify(edits)
  if (next === storedDraft) return
  storedDraft = next
  await library.saveDraft(edits)
}

function editFromScore(): void {
  backToRoll = surface.value === 'roll'
  surface.value = 'score'
}
watch(() => player.value?.editing, editing => {
  if (editing || !backToRoll) return
  backToRoll = false
  surface.value = 'roll'
})

async function drawStrip({ id }: ScoreDocumentSummary): Promise<Strip | undefined> {
  // A song deleted in another tab keeps a blank cover until the list refreshes.
  const score = await library.loadScore(id).catch(() => undefined)
  if (!score) return
  const { version } = toScoreData(score)
  return readStrip(readHoles(version), version.measures.length * 4)
}

function importFile(file: File): void {
  if (intake.fileLocked.value || recording.value) return
  openShelf()
  void prepareImport(file)
}

const accepting = computed(() => !recording.value && !clipping.value && !progress.value)
function onDrag(event: DragEvent): void {
  if (!event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  dragging.value = accepting.value
}
function onDragLeave({ currentTarget, relatedTarget }: DragEvent): void {
  if (!(relatedTarget instanceof Node && (currentTarget as HTMLElement).contains(relatedTarget))) dragging.value = false
}
async function onDrop(event: DragEvent): Promise<void> {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (!file || !accepting.value || event.dataTransfer?.files.length !== 1) return
  if (file.name.toLowerCase().endsWith('.json') || file.type === 'application/json') return importFile(file)
  openIntake()
  await intake.chooseFile(file)
}

/** The score must not react to its own shortcuts while something else is in front. */
function guardKeys(event: KeyboardEvent): void {
  if (covered.value && ['KeyF', 'KeyZ'].includes(event.code)) event.stopImmediatePropagation()
  if (event.key === 'Tab') pressed = null
  if (handlePlaybackKey(event) || roomControls.value?.settings || !startsSearch(event)) return
  if (event.key === '/') event.preventDefault()
  void searchShelf()
}
/** Typing in the room looks for a song. The letter itself lands in the search field, but the slash only opens it. */
function startsSearch(event: KeyboardEvent): boolean {
  if (!inRoom.value || sheetOpen.value || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return false
  if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, button, a, [contenteditable]')) return false
  // Once the user has started to walk, letters are steps.
  if (event.key === '/' || document.querySelector('canvas[data-walking=true]')) return event.key === '/'
  // An input method reports "Process" for the first key of a word.
  return event.key === 'Process' || (event.key !== ' ' && [...event.key].length === 1)
}
async function searchShelf(): Promise<void> {
  // A key opens the shelf here, whatever was pressed before.
  pressed = null
  openShelf()
  await nextTick()
  shelf.value?.focusSearch()
}
function escape(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
  if (shelfOpen.value) closeShelf()
  else if (intakeOpen.value) closeIntake()
}
</script>

<template>
  <main class="roll-studio" @pointerdown.capture="rememberPress" @dragenter="onDrag" @dragover="onDrag" @dragleave="onDragLeave" @drop.prevent="onDrop">
    <StudioRoom ref="roomControls" v-show="inRoom" :volume="volume" @volume="volume = $event" v-bind="room" :visible="inRoom && !sheetOpen" :inert="sheetOpen"
      @play="player?.playPause()" @opening="player?.playPause($event)" @stop="player?.stop()" @seek="player?.locate($event)" @seek-measure="player?.seekMeasure($event)" @tempo="player?.setTempo($event)" @source="player?.setMode($event)"
      @preview="player?.preview($event)" @open="enter" @select="stand" @arrange="arrange" @shelf="openShelf" @add="openIntake" />
    <div v-if="opened" class="desk" :class="{ away: inRoom, rolled: surface === 'roll' }" :inert="inRoom || sheetOpen">
      <header class="bar" :inert="grid?.reading">
        <button class="round" type="button" data-test="to-room" :aria-label="t('studio.room')" :title="t('studio.room')" @click="showRoom"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg></button>
        <h1 :title="title">{{ title }}</h1>
        <div class="surfaces" role="group" :aria-label="t('roll.view')">
          <button type="button" data-test="to-score" :aria-pressed="surface === 'score'" @click="surface = 'score'">{{ t('roll.staff') }}</button>
          <button type="button" data-test="to-roll" :aria-pressed="surface === 'roll'" @click="surface = 'roll'">{{ t('roll.roll') }}</button>
        </div>
        <button class="round" type="button" data-test="to-shelf" :aria-label="t('common.scores')" :title="t('common.scores')" @click="openShelf"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4v16M9 4v16M13 4.5l4.5 15.2" /></svg></button>
        <button v-if="transcription" class="working" type="button" data-test="to-intake" :title="transcription.title" @click="openIntake">{{ transcription.label }}</button>
        <button v-else class="round" type="button" data-test="to-intake" :aria-label="t('library.new')" :title="t('library.new')" @click="openIntake"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
      </header>
      <ArrangementGrid :key="openings" ref="grid" studio :volume="volume" :data="opened.data" :save-score="library.saveScore" :export-score="library.exportScore"
        :score-draft="opened.document.draft ?? undefined" :source-version="opened.source.version" :corrected-signature="opened.document.edits.keySignature"
        :transpose-offset="opened.document.view.transposeOffset" :covered="covered" :resume-beat="places.beats[opened.document.id]" :ribbon="ribbon"
        @draft-change="saveDraft" @transpose="library.saveTransposeOffset" @edit="editFromScore" @rest="currentId && rest(currentId, $event)"
        @update:ribbon="mark(opened.document.id, $event)" />
    </div>
    <canvas v-show="!inRoom && opened" ref="canvas" class="machine" aria-hidden="true" />
    <RollStage v-if="player" :volume="volume" :key="openings" :machine="machine" :player="player" :reading="surface === 'score'" :hidden="inRoom" :ribbon="ribbon" :inert="sheetOpen" />

    <Transition name="dim">
      <div v-if="intakeOpen" class="dim" @click.self="beganHere($event) && closeIntake()">
        <RollIntake :intake="intake" @click.self="beganHere($event) && closeIntake()" @close="closeIntake" @shelf="openShelf" @download="library.download" @sound="player?.pause()" />
      </div>
    </Transition>
    <div class="dim shelf-place" :class="{ shown: shelfOpen }" :inert="!shelfOpen" @click.self="beganHere($event) && closeShelf()">
      <RollShelf ref="shelf" :scores="scores" :current="currentId" :slots="places.slots" :opened-at="places.openedAt" :persistent="persistent"
        :transcription="transcription" :locked="intake.fileLocked.value" :progress="progress" :confirmation="confirmation" :transfer-error="problem || undefined" :read-strip="drawStrip"
        @select="select" @play="play" @open="open" @open-example="openExample" @create="openIntake" @close="closeShelf" @rename="rename" @remove="remove" @arrange="arrange"
        @import-file="importFile" @export-library="prepareExport" @export-card="exportCard" @confirm-transfer="confirm" @cancel-transfer="confirmation = undefined"
        @clear-error="transferError = undefined; seedFailed = false" />
    </div>
    <Teleport v-if="feedback && !sheetOpen" :to="grid?.reading ? '.score-workspace.reading' : 'body'">
      <output class="key-feedback">{{ feedback }}</output>
    </Teleport>
    <p v-if="problem && !shelfOpen" class="toast problem" role="alert">{{ problem }}</p>
    <div v-if="finishedSong && !shelfOpen" class="toast" role="status">
      <span>{{ t('roll.finished', { title: finishedSong.title }) }}</span>
      <button type="button" data-test="show-finished" @click="open(finishedSong.id, 'read')">{{ t('roll.show') }}</button>
      <button class="round" type="button" :aria-label="t('common.dismiss')" @click="finishedSong = undefined"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M6 18L18 6" /></svg></button>
    </div>
    <div v-if="dragging" class="drop">{{ t('roll.drop') }}</div>
  </main>
</template>

<style scoped>
.key-feedback { position: fixed; z-index: 120; left: 50%; top: 12%; transform: translateX(-50%); padding: 6px 14px; border-radius: 18px; background: #211c18e6; color: #fff9ed; font: 500 14px/1.5 system-ui; font-variant-numeric: tabular-nums; pointer-events: none; }
.desk { display: flex; box-sizing: border-box; height: 100%; flex-direction: column; }
.desk > .score-workspace { flex: 1; height: auto; padding: 0 16px; }
.desk > .score-workspace.reading { padding: 0; }
/* The room is in front. The score stays laid out, so coming back costs nothing. */
.desk.away { visibility: hidden; }
.bar { position: relative; z-index: 44; display: flex; height: 56px; flex: none; box-sizing: border-box; align-items: center; gap: 6px; padding: 0 16px; }
.bar h1 { overflow: hidden; min-width: 0; margin: 0 auto 0 4px; font: 500 19px/1.4 var(--serif); text-overflow: ellipsis; white-space: nowrap; }
/* The playback controls stay where they are when the roll replaces the staves. */
.desk :deep(.score-controls) { z-index: 44; top: 0; left: 0; margin-bottom: 14px; box-shadow: 0 0 0 .5px var(--edge), 0 12px 16px -12px #2b170a59; }
.desk :deep(.score-workspace:not(.reading) > .score-stage) { padding: 0 0 24px; }
.rolled :deep(.score-stage) { overflow: hidden; }/* On a phone the buttons of the keyboard share the line with the words of the roll. */
@media (max-width: 620px) { .rolled :deep(.roll-keyboard:not(.closed) .tabs) { background: none; --lit: #f0dcb4; --lit-2: #cbb893; } }
button { border: 0; background: transparent; color: inherit; font: 500 14px var(--font); cursor: pointer; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
svg { width: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.round { display: grid; width: 40px; height: 40px; flex: none; padding: 0; place-items: center; border-radius: 50%; }
.round:hover { background: var(--fill); }
.surfaces { display: flex; flex: none; padding: 3px; border-radius: 19px; background: var(--fill); }
.surfaces button { min-height: 32px; padding: 0 16px; border-radius: 16px; color: var(--label-2); }
.surfaces [aria-pressed=true] { background: var(--glass-solid); color: var(--label); box-shadow: 0 1px 4px #0003; }
.working { max-width: 190px; min-height: 36px; overflow: hidden; padding: 0 14px; border-radius: 18px; background: var(--accent-tint); color: var(--accent); text-overflow: ellipsis; white-space: nowrap; }
.machine { position: fixed; z-index: 40; inset: 0; display: block; width: 100%; height: 100%; pointer-events: none; }
.dim { position: fixed; z-index: 46; inset: 0; overflow-y: auto; background: #120d0ac9; }
.shelf-place { z-index: 48; display: grid; padding: 4vh 24px; place-items: center; overflow: hidden; background: #120d0a99; opacity: 0; visibility: hidden; transition: opacity .2s, visibility 0s .2s; }
.shelf-place.shown { opacity: 1; visibility: visible; transition-delay: 0s; }
.shelf-place > * { width: min(100%, 1120px); height: 100%; transform: translateY(14px); transition: transform .3s cubic-bezier(.2, .8, .2, 1); }
.shelf-place.shown > * { transform: none; }
.toast { position: fixed; z-index: 49; bottom: 112px; left: 50%; display: flex; max-width: calc(100vw - 32px); box-sizing: border-box; margin: 0; padding: 6px 8px 6px 20px; align-items: center; gap: 8px; border-radius: 26px; background: var(--glass-solid); box-shadow: var(--glass-shadow); color: var(--label); font-size: 14px; transform: translateX(-50%); }
.toast span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toast > button:not(.round) { min-height: 40px; flex: none; padding: 0 12px; border-radius: 20px; color: var(--accent); font-weight: 600; }
.toast > button:not(.round):hover { background: var(--fill); }
.problem { padding: 12px 20px; color: var(--danger); }
.drop { position: fixed; z-index: 50; inset: 12px; display: grid; place-items: center; border: 2px solid var(--accent); border-radius: 14px; background: color-mix(in srgb, var(--room) 84%, transparent); color: var(--lit); font: 500 26px var(--serif); pointer-events: none; }
@media (max-width: 620px) {
  .bar { gap: 2px; padding: 0 6px; }
  .bar h1 { font-size: 16px; }
  .surfaces button { padding: 0 11px; font-size: 13px; }
  .working { max-width: 96px; padding: 0 10px; font-size: 12px; }
  .desk > .score-workspace { padding: 0 8px; }
  .shelf-place { padding: 0; }
  /* The times go below the bar and the source joins that line, so the four tools have room for a finger. */
  .desk :deep(.score-controls:not(.editing-controls)) { gap: 4px 6px; }
  .desk :deep(.score-controls:not(.editing-controls) .player-controls) { display: flex; flex-basis: 100%; }
  .desk :deep(.score-controls:not(.editing-controls) .playback-controls) { grid-template: 'transport track track' 'transport elapsed duration' / auto minmax(0, 1fr) auto; gap: 0 12px; }
  .desk :deep(.score-controls:not(.editing-controls) .playback-source-options) { right: 0; left: auto; }
  .desk :deep(.score-controls:not(.editing-controls) .score-actions) { flex: 1 0 144px; justify-content: flex-end; gap: 0; }
  .desk :deep(.score-controls:not(.editing-controls) .tool-button.icon) { flex: 0 1 44px; min-width: 0; min-height: 44px; }
  /* The page is wider than the screen. Its title stays in the part that is seen first. */
  .desk :deep(.score-workspace:not(.reading) .score-title) { width: calc(100vw - 92px); box-sizing: border-box; margin-bottom: 22px; }
}
/* The bar above already names the song, and here the staves need its height. */
@media (max-width: 620px) and (max-height: 640px) {
  .desk :deep(.score-workspace:not(.reading) .score-sheet:not(.editing-score)) { padding-top: 14px; }
  .desk :deep(.score-workspace:not(.reading) .score-sheet:not(.editing-score) .score-title) { display: none; }
  .desk :deep(.score-workspace:not(.reading) .score-sheet:not(.editing-score) .score-marking) { margin-top: 0; }
}
.dim-enter-active, .dim-leave-active { transition: opacity .24s ease; }
.dim-enter-from, .dim-leave-to { opacity: 0; }
/* One line has no room left for the progress bar here, so playback gets a line of its own. */
@media (min-width: 621px) and (max-width: 830px) {
  .desk :deep(.score-controls:not(.editing-controls)) { flex-wrap: wrap; gap: 6px 10px; border-radius: 24px; }
  .desk :deep(.score-controls:not(.editing-controls) .player-controls) { flex-basis: 100%; }
  .desk :deep(.score-controls:not(.editing-controls) .score-actions) { margin-left: auto; padding-left: 0; border: 0; }
  /* The source now ends its line and the key starts one, so their menus open inwards. */
  .desk :deep(.playback-source-options) { right: 0; left: auto; transform: none; }
  .desk :deep(.key-panel) { right: auto; left: 0; }
}
/* A phone on its side. Each row is laid out wider than the page and drawn smaller, so both staves fit above the keys. */
@media (max-height: 480px) and (orientation: landscape) {
  .desk { --fit: 1.5; }
  .bar { height: 44px; }
  .bar h1 { font-size: 17px; }
  .desk :deep(.score-controls) { min-height: 0; margin-bottom: 4px; padding-block: 2px; }
  .desk :deep(.score-controls:not(.editing-controls)) { row-gap: 2px; }
  /* Editing keeps to two lines: its tools, then playback. */
  .desk :deep(.editing-controls) { gap: 0 8px; }
  .desk :deep(.editing-controls .key-trigger span) { display: none; }
  .desk :deep(.editing-controls .score-actions) { order: 1; margin-left: auto; padding: 0; }
  .desk :deep(.editing-controls .player-controls) { order: 2; }
  /* The editor places its controls by the full-size drawing, so it keeps that size. */
  .desk :deep(.score-sheet.exact:not(.editing-score)) { position: relative; min-width: 0; padding-top: 8px; overflow-x: clip; }
  .desk :deep(.exact:not(.editing-score) .score-title) { display: none; }
  .desk :deep(.exact:not(.editing-score) .score-marking) { position: absolute; top: 20px; left: 46px; margin: 0; }
  .desk :deep(.exact:not(.editing-score) .system-row) { margin-bottom: 8px; }
  .desk :deep(.exact:not(.editing-score) .score-system) { zoom: calc(1 / var(--fit)); width: 100% !important; min-height: 0 !important; }
  .desk :deep(.exact:not(.editing-score) .score-system svg) { width: 100% !important; height: auto !important; }
  .desk :deep(.exact:not(.editing-score) .playhead) { height: calc(262px / var(--fit)); }
  /* Half of the thumb is 5px. Its centre must keep meeting the line. */
  .desk :deep(.exact:not(.editing-score) .system-progress) { --inset: calc(17px / var(--fit) - 5px); width: calc(100% - 2 * var(--inset)); margin-inline: var(--inset); }
}
@media (max-height: 370px) and (orientation: landscape), (max-height: 400px) and (max-width: 830px) and (orientation: landscape) { .desk { --fit: 1.85; } }
/* Two lines of controls leave less height, so the empty space above the staves goes. */
@media (max-height: 400px) and (max-width: 830px) and (orientation: landscape) {
  .desk :deep(.exact:not(.editing-score) .score-system) { margin-top: -60px; }
  .desk :deep(.exact:not(.editing-score) .system-progress) { position: relative; z-index: 1; }
  .desk :deep(.exact:not(.editing-score) .score-marking) { top: 15px; left: 20px; }
}
/* The browser shows its own bars as well. Playback goes back to one line, without the times, and both staves stay above the keys. */
@media (max-height: 340px) and (orientation: landscape) {
  .desk { --fit: 1.5; }
  .bar { height: 40px; }
  .desk :deep(.score-controls:not(.editing-controls)) { min-height: 44px; margin-bottom: 0; padding-block: 0; flex-wrap: nowrap; gap: 8px; }
  .desk :deep(.score-controls:not(.editing-controls) .player-controls) { flex-basis: 0; }
  .desk :deep(.score-controls:not(.editing-controls) .playback-controls) { grid-template: 'transport track' / auto minmax(0, 1fr); }
  .desk :deep(.score-controls:not(.editing-controls) .playback-controls time), .desk :deep(.score-controls:not(.editing-controls) .key-trigger span) { display: none; }
  .desk :deep(.score-controls:not(.editing-controls) .score-actions) { gap: 0; }
  .desk :deep(.exact:not(.editing-score) .score-system) { margin-top: -60px; }
  .desk :deep(.exact:not(.editing-score) .system-progress) { position: relative; z-index: 1; }
  .desk :deep(.exact:not(.editing-score) .score-marking) { top: 15px; left: 20px; }
}
@media (max-height: 300px) and (orientation: landscape) { .desk { --fit: 1.85; } }
@media (pointer: coarse) {
  .round { width: 44px; height: 44px; }
  .surfaces button { min-height: 38px; }
  .desk :deep(.tool-button.icon), .desk :deep(.tool-button.history) { width: 40px; min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) { .shelf-place, .shelf-place > * { transition: none; } }
</style>
