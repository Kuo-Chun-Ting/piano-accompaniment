<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { RollIntake } from '~/composables/useRollIntake'
import projector from '~/assets/roll/model/projector.webp'
import ClipEditor from './ClipEditor.vue'
import RollCloth from './RollCloth.vue'
import RollSource from './RollSource.vue'
import RollTake from './RollTake.vue'

const props = defineProps<{ intake: RollIntake }>()
const emit = defineEmits<{ download: [file: File], close: [], shelf: [], /** Something here is about to sound. */ sound: [] }>()
const { t } = useI18n()
const { file, error, checking, clip, clipping, recording, link, limits, fileLocked, choosing, phase, phases } = props.intake

/** Two versions stand side by side until one is chosen. `?intake=B` opens the dark room with its projector. */
const theatre = new URLSearchParams(window.location.search).get('intake')?.toUpperCase() === 'B'
type Page = 'sources' | 'clip' | 'sound'
/** From the top of the cloth to its end. */
const ORDER: Page[] = ['sources', 'clip', 'sound']
const FOLD_MS = 420

const root = ref<HTMLElement>()
const picker = ref<HTMLInputElement>()
const source = ref<{ focus: () => void, select: () => void }>()
const cloth = ref<InstanceType<typeof RollCloth>>()
/** The video plays, so its part of the cloth can be shown. */
const showing = ref(false)
/** Asking for another link while a recording is still kept. */
const asking = ref(false)
const linkError = ref('')
/** Each video gets its own player, even when one link replaces another. */
const reel = ref(0)
const askingForSource = computed(() => choosing.value || (asking.value && Boolean(clip.value)))
const loadingVideo = computed(() => clipping.value && !showing.value)
const page = computed<Page>(() => showing.value ? 'clip' : askingForSource.value ? 'sources' : 'sound')
/** In the theatre the question is asked on a card before any cloth hangs. */
const card = ref<'open' | 'folding'>()
const beam = computed(() => {
  if (!theatre) return 0
  if (phase.value !== undefined) return 0.45 + 0.55 * (phase.value + 1) / phases.length
  return page.value === 'clip' ? 0.9 : 0.7
})

onMounted(async () => {
  if (theatre && page.value === 'sources') card.value = 'open'
  else await cloth.value?.drop(readPage)
  await nextTick()
  focusPage()
})
watch(clipping, on => { if (!on) showing.value = false })
watch(file, () => { asking.value = false })
// Runs before the page is redrawn, so the old one can still be printed on the cloth.
watch(page, (next, previous) => {
  const forward = ORDER.indexOf(next) > ORDER.indexOf(previous)
  if (!theatre) cloth.value?.remember(findPage(previous), forward)
  void turnTo(next, previous, forward)
})

async function turnTo(next: Page, previous: Page, forward: boolean): Promise<void> {
  if (!theatre) await cloth.value?.wind(readPage, forward)
  else if (previous === 'sources') await foldCard()
  else if (next === 'sources') await openCard()
  await nextTick()
  if (page.value === next) focusPage()
}
async function foldCard(): Promise<void> {
  card.value = 'folding'
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  await new Promise(resolve => setTimeout(resolve, calm ? 0 : FOLD_MS))
  // The video failed meanwhile, and the card is needed again.
  if (page.value === 'sources') return
  card.value = undefined
  await cloth.value?.drop(readPage)
}
async function openCard(): Promise<void> {
  await cloth.value?.lift()
  card.value = 'open'
}

function readPage(): HTMLElement | undefined {
  return findPage(page.value)
}
function findPage(name: Page): HTMLElement | undefined {
  return root.value?.querySelector<HTMLElement>(`[data-page=${name}]`) ?? undefined
}
function focusPage(): void {
  if (page.value === 'sources') source.value?.focus()
  else if (page.value === 'clip') findPage('clip')?.querySelector<HTMLElement>('.clip-editor')?.focus({ preventScroll: true })
}

function onFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = input.files?.[0]
  input.value = ''
  if (value) void props.intake.chooseFile(value)
}
function editLink(): void {
  linkError.value = ''
  clipping.value = false
}
function loadLink(): void {
  // Editing the link stops the loading, so a second request can only be for the same video.
  if (loadingVideo.value) return
  linkError.value = ''
  // Another video starts from its own beginning.
  asking.value = askingForSource.value
  reel.value++
  props.intake.openClip()
}
async function askAgain(code = ''): Promise<void> {
  clipping.value = false
  linkError.value = code
  asking.value = Boolean(clip.value)
  await nextTick()
  source.value?.select()
}
function reselect(): void {
  asking.value = false
  linkError.value = ''
  reel.value++
  props.intake.openClip()
}
const sourceProps = computed(() => ({
  limits, loading: loadingVideo.value, busy: checking.value, linkError: linkError.value, fileError: error.value, canReturn: asking.value && Boolean(clip.value),
}))
const sourceEvents = { load: loadLink, edit: editLink, invalid: () => { linkError.value = 'invalid' }, choose: () => picker.value?.click(), back: () => { asking.value = false } }
</script>

<template>
  <section ref="root" class="roll-intake" :class="{ showing, theatre }" :aria-label="t('transcription.workspace')">
    <input ref="picker" type="file" hidden accept=".wav,audio/wav" :aria-label="t('transcription.file')" :disabled="fileLocked" @change="onFile">
    <nav v-if="!recording">
      <button type="button" data-test="intake-shelf" :aria-label="t('common.scores')" @click="emit('shelf')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4v16M9 4v16M13 4.5l4.5 15.2" /></svg></button>
      <button type="button" data-test="intake-close" :aria-label="t('common.close')" @click="emit('close')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6" /></svg></button>
    </nav>
    <div v-if="card" class="card" :class="card">
      <RollSource ref="source" v-model:link="link" v-bind="sourceProps" v-on="sourceEvents" />
    </div>
    <RollCloth ref="cloth" :bolt="!theatre" :dark="theatre ? 1 : 0" :beam="beam" @outside="recording || emit('close')">
      <template #air><div v-if="theatre" class="beam" :style="{ opacity: beam * .34 }" /></template>
      <div v-if="askingForSource && !showing && !theatre" class="page" data-page="sources">
        <RollSource ref="source" v-model:link="link" v-bind="sourceProps" v-on="sourceEvents" />
      </div>
      <div v-if="page === 'sound'" class="page" data-page="sound">
        <RollTake :intake="intake" :loading="loadingVideo" :link-error="linkError" :light="theatre"
          @download="emit('download', $event)" @choose="picker?.click()" @reselect="reselect" @sound="emit('sound')" />
      </div>
      <!-- The video needs its real size while it loads, so it waits out of sight instead of being hidden. -->
      <div v-if="clipping" class="page" :class="{ waiting: !showing }" data-page="clip">
        <ClipEditor :key="reel" cinema class="cinema" :inert="!showing" :previous="asking || choosing ? undefined : clip" :initial-link="link" :disabled="fileLocked || checking"
          @ready="showing = true" @failed="askAgain" @change="askAgain()" @back="clipping = false" @recording="recording = $event" @sound="emit('sound')" @done="intake.acceptClip" />
      </div>
    </RollCloth>
    <img v-if="theatre" class="projector" :src="projector" alt="">
  </section>
</template>

<style scoped>
.roll-intake { position: relative; display: grid; min-height: 100%; overflow: clip; color: #2c1b0f; color-scheme: light; --danger: #8e1f16; --accent: #8a3a10; --above: 54px; }
.roll-intake > .card, .roll-intake > .roll-cloth { grid-area: 1 / 1; }
.theatre { background: radial-gradient(ellipse at 50% 34%, #0000, #000000b3 78%); }
nav { position: absolute; z-index: 3; top: 14px; right: 16px; display: flex; gap: 4px; color-scheme: dark; }
nav button { display: grid; width: 44px; min-height: 44px; padding: 0; place-items: center; border: 0; border-radius: 50%; background: #2a1c12b8; color: #f3e9da; cursor: pointer; }
nav button:hover { background: #4a3322; }
nav button:focus-visible { outline: 2px solid #e8b877; outline-offset: 2px; }
nav svg { width: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
.page { display: grid; box-sizing: border-box; min-height: inherit; padding: 40px 64px 34px; align-content: center; justify-items: center; container-type: inline-size; }
.page[data-page=clip] { padding-block: 22px 16px; }
.waiting { position: absolute; inset: 0; opacity: 0; pointer-events: none; }

/* Ink and sewn things. Every page on the cloth uses the same few. */
.roll-intake :deep(h1), .roll-intake :deep(h2) { margin: 0 0 14px; font: 500 28px/1.4 var(--serif); text-wrap: balance; }
.roll-intake :deep(p) { margin: 0; font-size: 14px; line-height: 1.55; }
.roll-intake :deep(.error) { color: var(--danger); font-weight: 600; }
.roll-intake :deep(.sources .unseen) { position: absolute; overflow: hidden; width: 1px; height: 1px; clip-path: inset(50%); opacity: 0; white-space: nowrap; }
.card :deep(button), .page :deep(:is(.tools, .next, .sources, .clip-buttons, header) button) {
  min-height: 46px; padding: 0 22px; border: 1px solid transparent; border-image: url('~/assets/roll/model/patch.webp') 48 fill / 16px / 6px round repeat; border-radius: 6px; background: none; color: inherit; font: 550 15px var(--font); cursor: pointer;
}
.roll-intake :deep(.wav) { min-height: 58px; font-size: 16px; }
.roll-intake :deep(.next .primary) { min-height: 56px; padding: 0 38px; border-image-source: url('~/assets/roll/model/patch-madder.webp'); color: #fff2dd; font-size: 17px; font-weight: 650; }
.card :deep(button:active:enabled), .page :deep(button:active:enabled) { filter: brightness(.9); transform: translateY(1px) scale(.992); }
.card :deep(button:disabled), .page :deep(button:disabled) { opacity: .5; cursor: default; }
.roll-intake :deep(:is(button, input):focus-visible) { outline: 2px solid #8a3a10; outline-offset: 5px; }

.card { position: relative; z-index: 1; box-sizing: border-box; width: min(100% - 28px, 640px); padding: 60px 62px 54px; align-self: center; justify-self: center; border: 1px solid transparent; border-image: url('~/assets/roll/model/card.webp') 180 fill / 60px / 18px stretch; transform-origin: 50% 0; animation: lay .5s cubic-bezier(.2, .8, .2, 1); }
@keyframes lay { from { opacity: 0; transform: translateY(40px) rotate(-1.2deg); } }
.card.folding { animation: fold .42s cubic-bezier(.6, 0, .9, .5) forwards; }
@keyframes fold { 60% { opacity: 1; } to { opacity: 0; transform: perspective(900px) translateY(-46px) rotateX(-82deg); } }

/* The lens of the projector stands at the lower right, and dust in the room makes its light visible. */
.beam { position: absolute; inset: 0; filter: blur(16px); mix-blend-mode: screen; pointer-events: none; transition: opacity .8s; --lens-x: calc(100% - 78px); --lens-y: calc(100% - 92px); }
.beam::before { content: ''; position: absolute; inset: 0; background: radial-gradient(circle at var(--lens-x) var(--lens-y), #ffe9bd, #ffdf9f80 16%, #ffd98f2e 48%, #ffd98f0a 80%); clip-path: polygon(var(--lens-x) var(--lens-y), 16% 58%, 14% 70px, 86% 70px); }
.projector { position: absolute; z-index: 2; right: 0; bottom: -14px; width: 236px; pointer-events: none; }

/* The width follows from the height left over, so the buttons stay in view. */
.cinema { width: min(100%, 780px, max(280px, calc((100dvh - 386px - var(--above)) * 1.78))); padding: 0; }
.cinema :deep(header) { display: flex; min-height: 44px; margin: 0 0 18px; align-items: center; gap: 12px; }
.cinema :deep(header button:last-child) { margin-left: auto; }
.cinema :deep(header .clip-back) { order: -1; margin: 0; }
.cinema :deep(header button) { font-size: 14px; }
.cinema :deep(.clip-screen) { position: relative; border: 1px solid transparent; border-image: url('~/assets/roll/model/hem.webp') 78 / 26px / 23px round; background: #fff8ea59; }
.cinema :deep(.player-host) { min-height: 0; border-radius: 0; background: #0b0908; opacity: 0; }
.roll-cloth.still .cinema :deep(.player-host) { opacity: 1; transition: opacity .5s .1s; }
.cinema :deep(.player-host iframe) { min-height: 0; }
.cinema :deep(.clip-desk) { --card: #f3e4c6; --label: #2c1b0f; --label-2: #4d3722; --peg-room: 0px; position: relative; padding-top: 24px; }

/* The tuck with its scale lies under the timeline, which only adds what can be moved. It runs from hem to hem. */
.cinema :deep(.roll-scale) { --bleed: calc(50cqw + 64px - 50% - 26px); top: 54px; margin-bottom: -46px; }
/* In the dark room nothing on the sheet is brighter than its light. */
.theatre .cinema :deep(.roll-scale) { filter: brightness(.88) saturate(1.1); }
.cinema :deep(.clip-times), .cinema :deep(.timeline) { margin-inline: var(--peg-room); }
.cinema :deep(.clip-times) { margin-block: 4px 22px; }
.cinema :deep(.clip-times input) { width: 60px; height: 32px; font-size: 15px; }
.cinema :deep(.clip-times input:enabled:is(:hover, :focus)) { background: #fff8ea80; }
.cinema :deep(.timeline) { --rail: var(--accent); --held: var(--accent); height: 46px; border-radius: 0; background: none; }
.cinema :deep(.timeline::before) { display: none; }
.cinema :deep(.selected) { border: 0; background: #a0382a40; box-shadow: inset 0 2px 5px #3c1a0c66, inset 0 -1px 2px #3c1a0c40; }
.cinema :deep(.selected:has(.move:focus)) { outline: 2px solid #8a3a10; }
.cinema :deep(.move) { top: -12px; height: 24px; }
.cinema :deep(.move.lower) { top: auto; bottom: -12px; }
/* Each peg stands outside the selection, and a finger may miss it by a good deal on that side only.
   The plain timeline paints its handles over when they are pointed at. The second selector keeps the peg. */
.cinema :deep(.timeline [data-side]), .cinema :deep(.timeline:not([data-drag]) [data-side]:hover) { width: 37px; height: 88px; inset-block: -14px auto; border-radius: 0; background: url('~/assets/roll/model/peg.webp') 0 0 / 100% 100%; box-shadow: none; outline: none; }
.cinema :deep(.timeline [data-side=start]) { right: calc(100% - 12px); clip-path: inset(-4px 12px -4px -20px); }
.cinema :deep(.timeline [data-side=end]) { left: calc(100% - 12px); clip-path: inset(-4px -20px -4px 12px); }
.cinema :deep([data-side]::after) { display: none; }
.cinema :deep([data-side]::before) { content: ''; position: absolute; inset-block: -4px; width: 44px; border-radius: 6px; }
.cinema :deep([data-side=start]::before) { right: 12px; }
.cinema :deep([data-side=end]::before) { left: 12px; }
.cinema :deep(.timeline [data-side]:focus-visible::before) { outline: 2px solid #8a3a10; outline-offset: -2px; }
.cinema :deep(.timeline:not([data-drag]) [data-side]:hover) { filter: brightness(1.1); }
.cinema :deep(.timeline[data-drag=start] [data-side=start]), .cinema :deep(.timeline[data-drag=end] [data-side=end]) { filter: brightness(.92); transform: translateY(1px); }
.cinema :deep(.timeline .playhead) { inset-block: -24px -6px; width: 18px; background: url('~/assets/roll/model/pin.webp') 50% 0 / 18px 78px no-repeat; }
.cinema :deep(.timeline .playhead::after) { display: none; }
/* The recorded part soaks up more of the same dye. */
.cinema :deep(.timeline[inert] .selected) { background: linear-gradient(90deg, #a0382a8c var(--recorded), #a0382a2b var(--recorded)); }
.cinema :deep(.timeline[inert] [data-side]) { width: 37px; opacity: .6; }

.cinema :deep(.clip-buttons) { min-height: 56px; margin-top: 40px; gap: 14px; color: #4d3722; font-size: 15px; white-space: nowrap; }
.page :deep(.clip-buttons :is(.clip-listen, .clip-stop, .clip-record)) { display: grid; flex: none; width: 54px; height: 54px; min-height: 0; margin: 0; padding: 0; place-items: center; border: 0; border-image: none; border-radius: 50%; background: url('~/assets/roll/model/button-horn.webp') 50% / 66px 66px no-repeat; color: #ffeed4; opacity: 1; }
.page :deep(.clip-buttons .clip-record) { background-image: url('~/assets/roll/model/button-red.webp'); color: #ffe9d8; }
.page :deep(.clip-buttons :is(.clip-listen, .clip-stop, .clip-record):disabled) { opacity: .55; }
.page :deep(.clip-buttons .clip-record[aria-pressed=true]) { filter: brightness(.86); transform: translateY(1px) scale(.96); }
.page :deep(.clip-buttons .clip-cancel) { height: 46px; margin-left: 0; }
.page :deep(.clip-buttons .clip-cancel ~ .clip-record) { margin-left: auto; }
.cinema :deep(.clip-buttons [role=status]) { white-space: normal; }
.cinema :deep(:is(time, strong)) { font-size: 16px; }
.cinema :deep(.clip-notice) { margin-top: 20px; scroll-margin-block: 60px; border: 1px solid transparent; border-image: url('~/assets/roll/model/patch.webp') 48 fill / 16px / 6px round repeat; background: none; }
.cinema :deep(.clip-notice p) { text-align: left; }
.page :deep(.clip-notice button) { background: none; }
.cinema :deep(.clip-error) { margin-top: 18px; color: var(--danger); font-weight: 600; }

/* The roller reaches under the corner here, so it hangs below the buttons. */
@media (max-width: 1240px) { .roll-intake { --above: 78px; } }
@media (max-width: 900px) { .projector, .beam { display: none; } .page { padding-inline: 44px; } }
@media (max-height: 620px) { .projector { width: 170px; } .beam { --lens-x: calc(100% - 56px); --lens-y: calc(100% - 62px); } }
@media (max-width: 620px) {
  .page { padding: 26px 30px 22px; }
  .roll-intake :deep(h1) { font-size: 23px; }
  .roll-intake :deep(.next .primary) { padding: 0 26px; }
  .roll-intake :deep(.sources form button) { padding: 0 14px; }
  .card { padding: 46px 40px 40px; }
  .cinema { width: 100%; }
  .cinema :deep(header) { margin-bottom: 26px; }
  .cinema :deep(.clip-desk) { --peg-room: 16px; }
  .cinema :deep(.roll-scale) { --bleed: 28px; }
  /* The length stands below the time, so long times leave the round buttons their size. */
  .cinema :deep(.clip-buttons:has(.clip-stop)) { display: grid; grid-template: 'play stop time record' auto 'play stop length record' auto / auto auto minmax(0, 1fr) auto; gap: 0 9px; }
  .cinema :deep(.clip-buttons) { gap: 9px; font-size: 13px; }
  .cinema :deep(.clip-buttons .clip-listen) { grid-area: play; }
  .cinema :deep(.clip-buttons .clip-stop) { grid-area: stop; }
  .cinema :deep(.clip-buttons .clip-record) { grid-area: record; }
  .cinema :deep(.clip-buttons:has(.clip-stop) > span) { grid-area: time; align-self: end; }
  .cinema :deep(.clip-buttons output) { grid-area: length; margin: 0; align-self: start; }
  .cinema :deep(:is(time, strong)) { font-size: 14px; }
  .page :deep(.clip-buttons :is(.clip-listen, .clip-stop, .clip-record)) { width: 48px; height: 48px; background-size: 58px 58px; }
}
/* The smallest phone with the bars of its browser open. The record button stays in view. */
@media (max-width: 620px) and (max-height: 640px) {
  .page[data-page=clip] { padding-top: 12px; }
  .cinema :deep(header) { margin-bottom: 16px; }
  .cinema :deep(.clip-desk) { padding-top: 12px; }
  .cinema :deep(.clip-buttons) { margin-top: 30px; }
}
/* A phone on its side. The tools stand beside the video, so it and the whole scale fit on one screen. */
@media (max-height: 480px) and (min-width: 621px) {
  .roll-intake { --above: 46px; }
  nav { top: 2px; right: 2px; flex-direction: column-reverse; gap: 34px; }
  .card { padding-block: 44px 38px; }
  .page { padding-block: 22px 18px; }
  .page[data-page=clip] { padding-block: 12px 10px; }
  .cinema { --video: min(248px, 44cqw); display: grid; width: min(100%, 700px); grid-template-columns: var(--video) minmax(0, 1fr); column-gap: 40px; }
  .cinema :deep(header) { grid-area: 1 / 2; min-height: 40px; margin: 0; align-self: start; gap: 8px; }
  .cinema :deep(header button) { min-height: 40px; padding: 0 10px; font-size: 13px; line-height: 1.15; }
  .cinema :deep(.clip-screen) { grid-area: 1 / 1; }
  .cinema :deep(:is(.clip-desk, .clip-error)) { grid-column: 1 / -1; }
  .cinema :deep(.clip-desk) { padding-top: 14px; }
  /* The time takes a line of its own above the buttons, which keep their size whatever its length. */
  .cinema :deep(.clip-buttons) { position: absolute; right: 0; bottom: calc(100% - 6px); left: calc(var(--video) + 40px); margin: 0; flex-wrap: wrap; gap: 4px 10px; font-size: 13px; }
  .cinema :deep(.clip-buttons:has(.clip-stop) > span), .cinema :deep(.clip-buttons output) { order: -2; }
  .cinema :deep(.clip-buttons::before) { content: ''; order: -1; flex-basis: 100%; }
  .cinema :deep(.clip-buttons:not(:has(.clip-stop))::before) { display: none; }
  .cinema :deep(.clip-buttons .clip-stop ~ .clip-record) { margin-left: auto; }
  .cinema :deep(:is(time, strong)) { font-size: 14px; }
  .page :deep(.clip-buttons :is(.clip-listen, .clip-stop, .clip-record)) { width: 46px; height: 46px; background-size: 56px 56px; }
}
@media (prefers-reduced-motion: reduce) { .card, .card.folding { animation: none; } .beam { transition: none; } }
</style>
