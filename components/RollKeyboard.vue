<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { BLACK_REACH, CHEEK_WIDTH, keyStyle, trackStyle } from '~/shared/roll/keyArt'
import { FULL_RANGE, MIDDLE_C, type KeyMark, type KeyWindow } from '~/shared/roll/keyboard'
import { isBlack } from '~/shared/roll/rollNotes'

const props = defineProps<{
  sounding: KeyMark[]
  upcoming: KeyMark[]
  /** A chosen note. It is shown alone until playback goes on. */
  held?: KeyMark
  /** Set on a narrow screen, where 88 keys would be too thin to tell apart. */
  view?: KeyWindow
}>()
const emit = defineEmits<{ press: [midi: number] }>()
const open = defineModel<boolean>('open', { required: true })
const ahead = defineModel<boolean>('ahead', { required: true })
const { t } = useI18n()
const day = useRollDay()
const MEASURES = { '--reach': BLACK_REACH, '--cheek': CHEEK_WIDTH }

let whites = 0
const keys = Array.from({ length: FULL_RANGE.high - FULL_RANGE.low + 1 }, (_, i) => {
  const midi = FULL_RANGE.low + i
  const black = isBlack(midi)
  // Neighbours go down in separate pictures, so a pressed key always shows the side of the next one.
  const odd = !black && whites++ % 2 === 1
  return { midi, black, odd, label: midi % 12 ? '' : 'C' + (midi / 12 - 1), style: keyStyle(midi) }
})

const marks = computed(() => {
  const found = new Map<number, { state: 'held' | 'next' | 'down', hand: KeyMark['staff'] }>()
  if (props.held) return found.set(props.held.midi, { state: 'held', hand: props.held.staff })
  for (const { midi, staff } of ahead.value ? props.upcoming : []) found.set(midi, { state: 'next', hand: staff })
  for (const { midi, staff } of props.sounding) found.set(midi, { state: 'down', hand: staff })
  return found
})

let touched: number | undefined
/** The key under the finger, which answers even when it plays no note of the song. */
const finger = ref<number>()
function touch(event: PointerEvent): void {
  const key = event.target as HTMLElement
  // Touch holds on to the first key, and then the finger could not slide to the next.
  if (key.hasPointerCapture?.(event.pointerId)) key.releasePointerCapture(event.pointerId)
  if (event.type !== 'pointerdown' && !event.buttons) return
  const midi = Number(key.dataset.midi)
  if (!midi || midi === touched) return
  touched = finger.value = midi
  emit('press', midi)
}
function lift(): void {
  touched = finger.value = undefined
}
</script>

<template>
  <section class="roll-keyboard" :class="{ closed: !open, day, whole: !view }" :style="MEASURES" :aria-label="t('roll.keyboard')">
    <div class="tabs">
      <button v-if="open" type="button" data-test="ahead" :aria-pressed="ahead" :aria-label="t('roll.ahead')" :title="t('roll.ahead')" @click="ahead = !ahead">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="6" height="14" rx="1.5" fill="currentColor" /><rect x="14" y="5" width="6" height="14" rx="1.5" stroke-dasharray="2.5 2.5" /></svg>
      </button>
      <button type="button" data-test="keys" :aria-expanded="open" :aria-label="t(open ? 'roll.hideKeys' : 'roll.showKeys')" :title="t(open ? 'roll.hideKeys' : 'roll.showKeys')" @click="open = !open">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="open ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'" /></svg>
      </button>
    </div>
    <div v-if="open" class="bed">
      <span class="cheek left" aria-hidden="true" />
      <div class="keys" @pointerdown="touch" @pointerover="touch" @pointerup="lift" @pointercancel="lift" @pointerleave="lift">
        <div class="track" :style="trackStyle(view)">
          <i v-for="key in keys" :key="key.midi" :class="{ black: key.black, odd: key.odd, middle: key.midi === MIDDLE_C, touched: key.midi === finger }" :style="key.style"
            :data-midi="key.midi" :data-state="marks.get(key.midi)?.state" :data-hand="marks.get(key.midi)?.hand"><b v-if="key.label">{{ key.label }}</b></i>
        </div>
      </div>
      <span class="cheek right" aria-hidden="true" />
    </div>
  </section>
</template>

<style scoped>
.roll-keyboard {
  position: relative; flex: none;
  --white-up: url('~/assets/roll/model/keys-lamp-white-up.webp');
  --white-even: url('~/assets/roll/model/keys-lamp-white-even.webp');
  --white-odd: url('~/assets/roll/model/keys-lamp-white-odd.webp');
  --black-up: url('~/assets/roll/model/keys-lamp-black-up.webp');
  --black-down: url('~/assets/roll/model/keys-lamp-black-down.webp');
  --cheek-left: url('~/assets/roll/model/keys-lamp-cheek-left.webp');
  --cheek-right: url('~/assets/roll/model/keys-lamp-cheek-right.webp');
}
.day {
  --white-up: url('~/assets/roll/model/keys-day-white-up.webp');
  --white-even: url('~/assets/roll/model/keys-day-white-even.webp');
  --white-odd: url('~/assets/roll/model/keys-day-white-odd.webp');
  --black-up: url('~/assets/roll/model/keys-day-black-up.webp');
  --black-down: url('~/assets/roll/model/keys-day-black-down.webp');
  --cheek-left: url('~/assets/roll/model/keys-day-cheek-left.webp');
  --cheek-right: url('~/assets/roll/model/keys-day-cheek-right.webp');
}
.tabs { position: absolute; z-index: 2; right: 0; bottom: 100%; display: flex; gap: 2px; padding: 2px 4px 0; border-radius: 10px 10px 0 0; background: var(--page); }
.closed .tabs { position: static; justify-content: flex-end; }
.tabs button { display: grid; width: 36px; height: 30px; padding: 0; place-items: center; border: 0; border-radius: 8px; background: transparent; color: var(--lit-2); cursor: pointer; }
.tabs button:hover, .tabs [aria-pressed=true] { color: var(--lit); background: var(--veil); }
.tabs button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
svg { width: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }

/* The pictures are drawn at 9.2 to 1. A little lower only means a slightly lower seat. */
.bed { display: flex; height: clamp(92px, 9vw, 148px); overflow: hidden; background: #0b0a0a; }
.cheek { display: none; background-size: 100% 100%; }
.cheek.left { background-image: var(--cheek-left); }
.cheek.right { background-image: var(--cheek-right); }
.keys { overflow: hidden; flex: 52 1 0; touch-action: none; user-select: none; }
.track { position: relative; width: 100%; height: 100%; isolation: isolate; background: var(--white-up) 0 0 / 100% 100%; transition: transform .35s cubic-bezier(.3, .7, .2, 1), width .35s; }
i { position: absolute; top: 0; bottom: 0; cursor: pointer; }
i::before, i::after { content: ''; position: absolute; top: 0; right: var(--side); left: var(--side); height: 100%; clip-path: var(--shape); background-position: var(--at) 0; background-size: var(--zoom) 100%; opacity: 0; pointer-events: none; transition: opacity .05s; }
i::before { background-image: var(--white-even); }
i.odd::before { background-image: var(--white-odd); }
i::after { background-color: var(--hand); mix-blend-mode: multiply; }
b { position: absolute; right: 0; bottom: 17%; left: 0; color: #6b5c48; font: 500 10px var(--font); text-align: center; pointer-events: none; }
.middle b { color: #1a1410; font-weight: 700; }
.middle b::before { content: ''; position: absolute; bottom: calc(100% + 2px); left: calc(50% - 2.5px); width: 5px; height: 5px; border-radius: 50%; background: #1a1410; }
[data-hand=treble] { --hand: var(--sound-treble); }
[data-hand=bass] { --hand: var(--sound-bass); }
[data-state=down]::before, [data-state=held]::before, .touched::before { opacity: 1; }
[data-state=down]::after, [data-state=held]::after { opacity: .84; }
[data-state=next]:not(.black)::after { opacity: .5; background: linear-gradient(transparent 52%, var(--hand) 92%); }
[data-state]:is([data-state=down], [data-state=held]) b { color: #fff; }

.black { z-index: 1; bottom: auto; height: calc(100% * var(--reach)); }
.black::before, .black::after { height: calc(100% / var(--reach)); }
.black::before { background-image: var(--black-up); opacity: 1; transition: none; }
.black:is([data-state=down], [data-state=held], .touched)::before { background-image: var(--black-down); }
/* The colour lies on the wood, so its edges and its shine stay. */
.black::after { background-image: linear-gradient(var(--hand), var(--hand)), var(--black-down); background-position: 0 0, var(--at) 0; background-size: 100% 100%, var(--zoom) 100%; background-blend-mode: screen; mask: var(--black-down) var(--at) 0 / var(--zoom) 100%; mix-blend-mode: normal; }
.black[data-state=next]::after { background-image: linear-gradient(transparent 26%, var(--hand) 60%), var(--black-up); mask-image: var(--black-up); opacity: .7; }

/* With the whole keyboard in view there is room for a block at each end, and each carries one button. */
@media (min-width: 621px) {
  .whole .cheek { display: block; flex: var(--cheek) 1 0; }
  .whole:not(.closed) .tabs { inset: auto 0 0; justify-content: space-between; padding: 0 0 clamp(0px, 2vw - 14px, 14px); background: none; pointer-events: none; }
  .whole:not(.closed) .tabs button { width: min(44px, 100% * var(--cheek) / (52 + 2 * var(--cheek))); margin: 0 max(0px, (100% * var(--cheek) / (52 + 2 * var(--cheek)) - 44px) / 2); color: #cbb893; pointer-events: auto; }
  .whole:not(.closed) .tabs button:hover, .whole:not(.closed) .tabs [aria-pressed=true] { color: #f0dcb4; background: #f0dcb41f; }
}
@media (max-width: 620px) { .bed { height: 84px; } }
@media (max-height: 480px) { .bed { height: 60px; } }
@media (max-height: 340px) { .bed { height: 46px; } }
@media (pointer: coarse) {
  .tabs button { width: 44px; height: 36px; }
  .whole:not(.closed) .tabs button { height: 44px; }
}
@media (prefers-reduced-motion: reduce) { .track { transition: none; } }
@media print { .roll-keyboard { display: none; } }
</style>
