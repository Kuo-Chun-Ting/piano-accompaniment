<script setup lang="ts">
import { CHEEK_WIDTH, trackStyle } from '~/shared/roll/keyArt'
import { FULL_RANGE, keyLeft, type KeyWindow } from '~/shared/roll/keyboard'
import type { Hole, Phrase } from '~/shared/roll/rollNotes'

/** The metal bar that reads the paper, and the words sung at this moment. Its holes stand right above the keys. */
const props = defineProps<{ /** The keys that are down, as the keyboard shows them. */ pressed: Hole[], beat: number, day: boolean, view?: KeyWindow, phrase?: Phrase, /** Keeps the line of words even while nothing is sung. */ words: boolean, /** The practice ribbon lies at its start. */ marked?: boolean }>()

const bar = ref<HTMLElement>()
const track = ref<HTMLElement>()
defineExpose({ bar, track })

const HOLE_WIDTH = 0.27
const lit = computed(() => props.pressed.map(({ id, midi, staff }) => ({
  id, staff, style: { left: (keyLeft(midi) + 0.5 - HOLE_WIDTH / 2) / FULL_RANGE.whites * 100 + '%', width: HOLE_WIDTH / FULL_RANGE.whites * 100 + '%' },
})))
</script>

<template>
  <div class="roll-reader" :class="{ day, whole: !view }" :style="{ '--cheek': CHEEK_WIDTH }" aria-hidden="true">
    <div ref="bar" class="bar">
      <div ref="track" class="track" :style="trackStyle(view)">
        <b v-for="hole in lit" :key="hole.id" :data-hand="hole.staff" :style="hole.style" />
      </div>
    </div>
    <p v-if="words" class="words" :class="{ marked }"><span v-for="word in phrase?.words" :key="word.at" :class="{ sung: word.at <= beat }">{{ word.text }}</span></p>
  </div>
</template>

<style scoped>
.roll-reader { position: absolute; overflow: hidden; pointer-events: none; }
.track { position: relative; height: 20px; transition: transform .35s cubic-bezier(.3, .7, .2, 1), width .35s; }
/* The bar is longer than the keys by one block at each end. */
.track::before { content: ''; position: absolute; inset: 0 calc(-100% * var(--cheek) / 52); background: url('~/assets/roll/model/reader-lamp.webp') 0 0 / 100% 100%; }
.day .track::before { background-image: url('~/assets/roll/model/reader-day.webp'); }
b { position: absolute; top: 28%; bottom: 25%; border-radius: 30%; background: var(--light); box-shadow: 0 0 5px 1px var(--light), 0 0 16px 4px color-mix(in srgb, var(--light) 60%, transparent); }
[data-hand=treble] { --light: #ffc46b; }
[data-hand=bass] { --light: #ff86a8; }
.words { display: flex; box-sizing: border-box; height: 34px; margin: 0; padding: 0 96px; align-items: center; justify-content: center; gap: .34em; overflow: hidden; background: linear-gradient(#17130f, #0b0a0a 30%); color: #f1e8da66; font: italic 19px var(--serif); white-space: nowrap; }
.words span { transition: color .18s; }
.words .sung { color: #fff3dd; }
@media (min-width: 621px) {
  .whole .track { margin-inline: calc(100% * var(--cheek) / (52 + 2 * var(--cheek))); }
}
@media (max-width: 620px) { .words { padding: 0 88px 0 12px; font-size: 16px; } .words.marked { padding-left: 64px; } }
@media (prefers-reduced-motion: reduce) { .track { transition: none; } }
</style>
