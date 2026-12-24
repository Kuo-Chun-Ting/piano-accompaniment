<script setup lang="ts">
import { usePlaybackOutput } from '~/shared/audio/playbackOutput'
import { isPlayingOrLoading } from '~/shared/audio/playbackStatus'
import { useI18n } from 'vue-i18n'
import type { RollMachine } from '~/composables/useRollMachine'
import { positionBeat } from '~/shared/roll/playhead'
import type { RollPlayer } from '~/shared/roll/rollPlayer'
import { crossedHoles, isNotehead, readHeads, readPhrases, type Hole } from '~/shared/roll/rollNotes'
import { readStrip } from '~/shared/roll/rollShelf'
import { drawFlights, readTurn, type Flight } from '~/shared/roll/noteFlight'
import { createPianoTouch } from '~/shared/roll/pianoTouch'
import RollFlat from './RollFlat.vue'
import RollReader from './RollReader.vue'

const props = defineProps<{
  machine: RollMachine
  player: RollPlayer
  /** True once the roll has turned, or is turning, into the score. */
  reading: boolean
  /** The room is in front of both. */
  hidden: boolean
  /** Practice bookmark, as a bar index. */
  ribbon?: number
  /** From 0 to 100. */
  volume?: number
}>()

const { t } = useI18n()
const TURN_SECONDS = 2.2
// The staves show faintly under the lights while the notes land.
const DIMMED = 0.76
const HEAD = { width: 13, height: 9.5 }
const GLIDE_STOP = 0.4
/** Fast paper can pass a whole note between two frames. Its key stays down long enough to be seen. */
const PASSED_SECONDS = 0.12
/** Right at the end there is nothing left to play. */
const LAST = 0.999
const CONTROLS_GAP = 12
const sparks = ref<HTMLCanvasElement>()
const map = ref<HTMLElement>()
const shade = ref<HTMLElement>()
const reader = ref<{ bar: HTMLElement, track: HTMLElement }>()
const progress = ref(props.reading ? 1 : 0)
/** The line of words also holds the buttons of the keyboard here. */
const narrow = useRollMedia('(max-width: 620px)')
/** The reader stands on the keyboard, whose place depends on the page. */
const foot = ref({ left: '0px', width: '100%', bottom: '0px' })

const version = computed(() => props.player.version)
const holes = computed(() => props.player.holes)
const phrases = computed(() => readPhrases(version.value))
const total = computed(() => version.value.measures.length * 4)
const strip = computed(() => readStrip(holes.value, total.value))
/** The paper has no place of its own. It lies where the player is, and a hand on it moves the player. */
const beat = computed(() => positionBeat(props.player.position))
const bar = computed(() => props.player.position.measureIndex + 1)
/** The recording is heard instead of the notes, so the paper makes no sound of its own. */
const silent = computed(() => props.player.mode === 'reference')
const layout = computed(() => props.machine.layout.value)
const phrase = computed(() => {
  const index = phrases.value.findLastIndex(item => item.start <= beat.value + 1)
  const found = phrases.value[index]
  return found && beat.value < found.words.at(-1)!.at + 5 ? found : undefined
})

let flights: Flight[] = []
// The turn starts once the noteheads are placed.
let ready = props.reading
let leaving = false
/** Paper still moving after it was let go, in beats per second, and where that has brought it. */
let glide: { speed: number, beat: number } | undefined
/** The finger that took hold of the paper or the map. No other one moves it or lets it go. */
let drag: { id: number, y: number, at: number, resume: boolean, speed: number } | undefined
/** Keys that the paper has just passed, and the seconds they stay down. */
const passed = new Map<Hole, number>()
let edges: ResizeObserver | undefined
const touch = createPianoTouch(usePlaybackOutput(() => props.volume ?? 100))

onMounted(() => {
  watch(holes, load, { immediate: true })
  watch(layout, resize, { immediate: true })
  watch([() => props.player.stage, () => props.player.instrument, () => props.player.editing], followEdges, { immediate: true, flush: 'post' })
  window.addEventListener('resize', measure)
  props.machine.direct(direct)
  showProgress()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  props.machine.direct(undefined)
  edges?.disconnect()
  touch.dispose()
})

function load(): void {
  props.machine.hang(holes.value)
}
// Samples load when the roll is first shown, not for every song that is only heard in the room.
watch([() => props.reading, holes], () => { if (!props.reading) touch.load(holes.value.map(hole => hole.midi)) }, { immediate: true })

function resize(): void {
  const ratio = Math.min(devicePixelRatio, 2)
  sparks.value!.width = innerWidth * ratio
  sparks.value!.height = innerHeight * ratio
  if (progress.value > 0 && progress.value < 1) planFlights()
}

/** The paper hangs from under the playback controls down to the keyboard. */
function followEdges(): void {
  edges?.disconnect()
  edges = new ResizeObserver(measure)
  for (const element of [readControls(), props.player.instrument]) if (element) edges.observe(element)
  void measure()
}
async function measure(): Promise<void> {
  const keyboard = props.player.instrument?.getBoundingClientRect()
  // Behind the room the stage is not laid out, so its bar would seem to lie at the top of the page.
  if (props.hidden || !keyboard?.width) return
  foot.value = { left: keyboard.left + 'px', width: keyboard.width + 'px', bottom: innerHeight - keyboard.top + 'px' }
  await nextTick()
  const controls = readControls()?.getBoundingClientRect()
  const bar = reader.value?.bar.getBoundingClientRect()
  if (controls && bar) props.machine.place({ ceiling: controls.bottom + CONTROLS_GAP, line: bar.top, keys: readTrack() })
}
watch(() => props.hidden, () => { void measure() }, { flush: 'post' })
function readTrack(): { left: number, width: number } {
  const { left, width } = reader.value!.track.getBoundingClientRect()
  return { left, width }
}
function readControls(): HTMLElement | null | undefined {
  return props.player.stage?.querySelector<HTMLElement>('[data-score-controls]')
}

function direct(seconds: number): number | null {
  liftPassed(seconds)
  if (props.hidden) {
    settle()
    return null
  }
  coast(seconds)
  if (turn(seconds) === 1) return null
  // The keyboard slides on a narrow screen, and the paper lies on the same keys.
  if (props.player.keys && reader.value) props.machine.slide(readTrack())
  return beat.value
}

function onPaper(target: number): number {
  return Math.min(total.value * LAST, Math.max(0, target))
}
function movePaper(beats: number): void {
  const from = beat.value
  const to = onPaper(from + beats)
  // A touch that moves nothing must not count as starting the song.
  if (to === from) return
  props.player.scroll(to / total.value)
  press(crossedHoles(holes.value, from, to))
}
function coast(seconds: number): void {
  if (!glide) return
  // The controls have moved the music since the last frame, so it stays there.
  if (beat.value !== glide.beat) return release()
  movePaper(glide.speed * seconds)
  const speed = glide.speed * Math.exp(-seconds * 3.4)
  const still = beat.value === glide.beat || Math.abs(speed) < GLIDE_STOP
  glide = still ? undefined : { speed, beat: beat.value }
}
function release(): void {
  glide = undefined
  drag = undefined
  touch.stop()
  if (passed.size) {
    passed.clear()
    props.player.showPassed([])
  }
}
// A hand pauses the music first. Any other change comes from elsewhere and takes the paper out of the hand.
watch(() => props.player.status, status => { if (status !== 'paused') release() })
watch(() => props.reading || props.hidden, away => { if (away) release() })
watch([holes, () => props.player.mode], release)

function press(crossed: Hole[]): void {
  if (!crossed.length) return
  if (!silent.value) for (const hole of crossed.slice(0, 6)) touch.strike(hole.midi, 0.42)
  for (const hole of crossed) passed.set(hole, PASSED_SECONDS)
  props.player.showPassed([...passed.keys()])
}
function liftPassed(seconds: number): void {
  const down = passed.size
  for (const [hole, left] of passed) {
    if (left > seconds) passed.set(hole, left - seconds)
    else passed.delete(hole)
  }
  if (passed.size !== down) props.player.showPassed([...passed.keys()])
}

/** The music waits while a hand moves it. Returns whether it was on. */
function hold(): boolean {
  glide = undefined
  const on = isPlayingOrLoading(props.player.status)
  if (on) props.player.pause()
  return on
}

function grab(event: PointerEvent): void {
  if (event.button !== 0 || !event.isPrimary) return
  // A pen and a finger are both primary, each for its own kind.
  if (drag && drag.id !== event.pointerId) return
  const touched = event.currentTarget as HTMLElement
  touched.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, y: event.clientY, at: event.timeStamp, resume: hold(), speed: 0 }
}

function pull(event: PointerEvent): void {
  if (drag?.id !== event.pointerId) return
  const beats = (event.clientY - drag.y) / layout.value.beatPixels
  const seconds = Math.max(0.001, (event.timeStamp - drag.at) / 1000)
  drag = { ...drag, y: event.clientY, at: event.timeStamp, speed: drag.speed * 0.6 + beats / seconds * 0.4 }
  movePaper(beats)
}

function letGo(event: PointerEvent): void {
  if (drag?.id !== event.pointerId) return
  const { resume, speed, at } = drag
  drag = undefined
  if (resume) return void props.player.play(onPaper(beat.value) / total.value)
  if (event.timeStamp - at < 80) glide = { speed: Math.max(-24, Math.min(24, speed)), beat: beat.value }
}
function cancel(event: PointerEvent): void {
  if (drag?.id === event.pointerId) release()
}

function wheel(event: WheelEvent): void {
  hold()
  movePaper(-event.deltaY / layout.value.beatPixels)
}

function jump(event: PointerEvent): void {
  if (event.type === 'pointerdown') grab(event)
  if (drag?.id !== event.pointerId) return
  const box = map.value!.getBoundingClientRect()
  props.player.scroll(onPaper(total.value * (1 - (event.clientY - box.top) / box.height)) / total.value)
}
function step(event: KeyboardEvent): void {
  const bars = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
  if (!bars) return
  event.preventDefault()
  moveTo((bar.value - 1 + bars) * 4)
}
function moveTo(target: number): void {
  glide = undefined
  void props.player.locate(onPaper(target) / total.value)
}

watch(() => props.reading, async toScore => {
  if (props.hidden) return settle()
  if (toScore) return showScore()
  leaving = true
  await scoreDrawn()
  leaving = false
  planFlights()
}, { flush: 'post' })

/** Without anyone watching there is nothing to turn. */
function settle(): void {
  const goal = props.reading ? 1 : 0
  ready = props.reading
  if (progress.value === goal) return
  progress.value = goal
  hide(new Set())
  showProgress()
}

async function showScore(): Promise<void> {
  await scoreDrawn()
  planFlights()
  ready = true
}
/** Opening and closing the editor adds and removes rows, so the staves move once. */
async function scoreDrawn(): Promise<void> {
  await nextTick()
  for (let frames = 0; frames < 60; frames++) {
    await new Promise(requestAnimationFrame)
    const rows = [...props.player.stage?.querySelectorAll<HTMLElement>('[data-layout-ready]') ?? []]
    if (rows.length && rows.every(row => row.dataset.layoutReady === 'true')) return
  }
}

/** The noteheads on the page and the key presses they belong to. */
function readPage(): { hole: string, x: number, y: number }[] {
  return [...props.player.stage?.querySelectorAll<HTMLElement>('.system-row') ?? []].flatMap(row => {
    const { firstBar, lastBar } = row.dataset
    const bars = Array.from({ length: Number(lastBar) - Number(firstBar) + 1 }, (_, i) => Number(firstBar) - 1 + i)
    const heads = bars.flatMap(index => readHeads(version.value, holes.value, index))
    const drawn = [...row.querySelectorAll<SVGTextElement>('.vf-notehead > text:first-child')].filter(text => isNotehead(text.textContent ?? ''))
    if (drawn.length !== heads.length) return []
    return drawn.map((text, i) => ({ hole: heads[i]!.hole, ...headCentre(text) }))
  })
}

/** The text box is far taller than the head, but its baseline runs through the middle of the head. */
function headCentre(text: SVGTextElement): { x: number, y: number } {
  const matrix = text.getScreenCTM()!
  const { x, y } = new DOMPoint(Number(text.getAttribute('x')), Number(text.getAttribute('y'))).matrixTransform(matrix)
  return { x: x + HEAD.width / 2, y }
}

/** Only presses visible on both the paper and the page travel. The rest fade. */
function planFlights(): void {
  const scene = props.machine.scene.value
  if (!scene || !props.player.stage) return
  const byId = new Map(holes.value.map(hole => [hole.id, hole]))
  const view = props.player.stage.getBoundingClientRect()
  const found = readPage().flatMap(({ hole: id, x, y }) => {
    const hole = byId.get(id)
    if (!hole || y < view.top || y > view.bottom || !scene.holeRect(hole, beat.value)) return []
    return [{ hole, head: { x: x - HEAD.width / 2, y: y - HEAD.height / 2, ...HEAD } }]
  })
  const starts = found.map(item => item.hole.start)
  const first = Math.min(...starts)
  const span = Math.max(1, Math.max(...starts) - first)
  flights = found.map(item => ({ ...item, order: (item.hole.start - first) / span }))
  hide(new Set(flights.map(item => item.hole.id)))
}
function hide(ids: Set<string>): void {
  props.machine.scene.value?.hide(ids)
  props.machine.redraw()
}

function turn(seconds: number): number {
  if (!props.reading) ready = false
  const goal = (props.reading && ready) || leaving ? 1 : 0
  if (progress.value === goal) return goal
  const calm = props.machine.failed.value || matchMedia('(prefers-reduced-motion: reduce)').matches
  const direction = Math.sign(goal - progress.value)
  progress.value = calm ? goal : Math.min(1, Math.max(0, progress.value + direction * seconds / TURN_SECONDS))
  showProgress()
  if (progress.value === 0) hide(new Set())
  return progress.value
}
function showProgress(): void {
  const look = readTurn(progress.value)
  const { canvas, scene } = props.machine
  if (canvas.value) canvas.value.style.opacity = String(look.roll)
  // The staves only show while the notes are on their way. Without 3D there are no lights to see them by.
  shade.value!.style.opacity = String((1 - look.light) * (props.machine.failed.value ? 1 : 1 - (1 - DIMMED) * look.staves))
  props.player.stage?.style.setProperty('--ink', String(look.ink))
  const context = sparks.value!.getContext('2d')
  if (context && scene.value) drawFlights(context, flights, progress.value, props.machine.day.value, hole => scene.value!.holeRect(hole, beat.value))
}

/** A press during the turn finishes it at once. */
function finishTurn(): void {
  progress.value = props.reading ? 0.999 : 0.001
}
</script>

<template>
  <div v-show="!hidden">
    <div ref="shade" class="shade" />
    <div class="roll-stage" :class="{ away: progress === 1, lit: reading && progress > 0.74 }" @pointerdown.capture="progress > 0 && progress < 1 && finishTurn()">
      <canvas ref="sparks" class="sparks" aria-hidden="true" />
      <section class="face" :aria-label="t('roll.roll')" :inert="reading" :style="{ opacity: Math.max(0, 1 - progress * 5) }">
        <RollFlat v-if="machine.failed.value" :holes="holes" :beat="beat" :place="layout" />
        <div class="paper" @pointerdown="grab" @pointermove="pull" @pointerup="letGo" @pointercancel="cancel" @wheel.prevent="wheel" />
        <RollReader ref="reader" :style="foot" :pressed="player.performance?.pressed ?? []" :beat="beat" :day="machine.day.value" :view="player.keys" :phrase="phrase" :words="phrases.length > 0 || narrow" :marked="narrow && ribbon !== undefined" />
        <button v-if="narrow && ribbon !== undefined" class="ribbon low" type="button" data-test="map-ribbon" :aria-label="t('roll.ribbon', { bar: ribbon + 1 })" :title="t('roll.ribbon', { bar: ribbon + 1 })"
          :style="{ left: foot.left, bottom: foot.bottom }" @click="moveTo(ribbon * 4)">{{ ribbon + 1 }}</button>
        <p v-if="player.error" class="notice" :style="{ top: layout.paper.y + layout.spool.radius * 2 + 12 + 'px' }" role="alert">{{ t('errors.' + player.error) }}</p>
        <!-- A phone has no room for the map beside the paper, so its ribbon lies on the line of words. -->
        <div v-if="!narrow" class="map-place" :style="{ top: layout.spool.y + layout.spool.radius + 26 + 'px', height: Math.max(80, layout.line - layout.spool.y - layout.spool.radius - 76) + 'px' }">
          <div class="map" role="slider" tabindex="0" :aria-label="t('playback.progress')" aria-orientation="vertical" :aria-valuenow="bar" aria-valuemin="1" :aria-valuemax="version.measures.length"
            :aria-valuetext="t('playback.bar', { bar })" @pointerdown="jump" @pointermove="jump" @pointerup="letGo" @pointercancel="cancel" @keydown="step">
            <!-- Time runs upwards like the paper, so the strip is turned on its side. -->
            <svg ref="map" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <g transform="matrix(0 -1 -1 0 100 100)"><path class="bass" :d="strip.bass" /><path class="treble" :d="strip.treble" /></g>
            </svg>
            <i :style="{ bottom: beat / total * 100 + '%' }" />
          </div>
          <button v-if="ribbon !== undefined" class="ribbon" type="button" data-test="map-ribbon" :aria-label="t('roll.ribbon', { bar: ribbon + 1 })" :title="t('roll.ribbon', { bar: ribbon + 1 })"
            :style="{ bottom: ribbon * 4 / total * 100 + '%' }" @click="moveTo(ribbon * 4)">{{ ribbon + 1 }}</button>
          <span class="bar">{{ bar }} / {{ version.measures.length }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.roll-stage { position: fixed; inset: 0; z-index: 41; color: var(--lit); }
.roll-stage.away { visibility: hidden; pointer-events: none; }
.roll-stage.lit { pointer-events: none; }
/* Under the paper, so it only dims the score. */
.shade { position: fixed; z-index: 39; inset: 0; background: var(--room); pointer-events: none; }
.sparks { position: absolute; inset: 0; display: block; width: 100%; height: 100%; pointer-events: none; }
.face { position: absolute; inset: 0; }
.paper { position: absolute; inset: 0; cursor: grab; touch-action: none; }
.paper:active { cursor: grabbing; }
button { border: 0; color: inherit; font: 600 11px var(--font); cursor: pointer; }
button:focus-visible, .map:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.notice { position: absolute; left: 50%; margin: 0; padding: 8px 14px; border-radius: 6px; background: var(--glass-solid); color: var(--danger); font-size: 13px; transform: translateX(-50%); }
.map-place { position: absolute; right: max(6px, calc(2.9vw - 15px)); width: 46px; }
.map { position: relative; height: 100%; border-radius: 4px; background: var(--veil); cursor: pointer; touch-action: none; }
.map svg { display: block; width: 100%; height: 100%; }
.map path { fill: none; stroke-width: 2; vector-effect: non-scaling-stroke; }
.map .treble { stroke: var(--treble); }
.map .bass { stroke: var(--bass); }
.map i { position: absolute; right: -6px; left: -6px; height: 2px; margin-bottom: -1px; border-radius: 1px; background: var(--lit); box-shadow: 0 0 10px var(--accent); }
/* The same silk as on the staves, laid on its side with the fold at the map. */
.ribbon { position: absolute; right: calc(100% - 6px); width: 52px; height: 32px; margin-bottom: -16px; padding: 0 10px 0 4px; isolation: isolate; background: none; color: #ffeed8; font-variant-numeric: tabular-nums; text-shadow: 0 1px 1px #3c0804; }
.ribbon::before { content: ''; position: absolute; z-index: -1; top: -10px; left: 10px; width: 32px; height: 52px; background: url('~/assets/roll/model/ribbon.webp') 0 0 / 100% 100%; transform: rotate(90deg); }
.bar { position: absolute; top: calc(100% + 14px); right: -20px; left: -20px; color: var(--lit-2); font-size: 13px; font-variant-numeric: tabular-nums; text-align: center; }
/* A finger may miss the silk by a little. */
.ribbon::after { content: ''; position: absolute; inset: -7px 0; }
.ribbon.low { right: auto; width: 60px; height: 34px; margin: 0; padding: 0 0 0 6px; }
.ribbon.low::before { top: -9px; left: 16px; }
/* The keys begin right below, so here the room for the finger lies on the metal bar above. */
.ribbon.low::after { inset: -14px 0 0; }
</style>
