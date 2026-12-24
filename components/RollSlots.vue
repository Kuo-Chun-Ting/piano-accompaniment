<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { binding } from '~/assets/folio/print'
import type { ScoreDocumentSummary } from '~/shared/score-library/scoreDocument'

/** The three places beside the piano. */
defineProps<{ books: (ScoreDocumentSummary | null)[], current?: string, /** A book is waiting for a place. */ placing: boolean }>()
const emit = defineEmits<{ select: [id: string], put: [index: number], drop: [id: string, index: number], takeBack: [index: number] }>()
const { t } = useI18n()
const over = ref<number>()

function hover(event: DragEvent, index: number): void {
  if (!event.dataTransfer?.types.includes('text/x-score-id')) return
  event.preventDefault()
  over.value = index
}
function drop(event: DragEvent, index: number): void {
  over.value = undefined
  const id = event.dataTransfer?.getData('text/x-score-id')
  if (id) emit('drop', id, index)
}
function lift(event: DragEvent, book: ScoreDocumentSummary | null): void {
  if (book) event.dataTransfer?.setData('text/x-score-id', book.id)
}
</script>

<template>
  <section class="slots" :class="{ placing }" :aria-label="t('roll.beside')">
    <h3>{{ t(placing ? 'roll.choosePlace' : 'roll.beside') }}</h3>
    <ol>
      <li v-for="(book, index) in books" :key="index" data-test="slot" :class="{ over: over === index, empty: !book }" :style="book ? { '--cloth': binding(book.id).cloth } : undefined" :draggable="Boolean(book) && !placing"
        @dragstart="lift($event, book)" @dragenter="hover($event, index)" @dragover="hover($event, index)" @dragleave="over = undefined" @drop.stop.prevent="drop($event, index)">
        <button v-if="placing || book" class="spine" type="button" :aria-current="Boolean(book) && book!.id === current"
          :aria-label="placing ? t('roll.putHere', { number: index + 1 }) : undefined" @click="placing ? emit('put', index) : emit('select', book!.id)">{{ book?.title ?? index + 1 }}</button>
        <span v-else aria-hidden="true">{{ index + 1 }}</span>
        <button v-if="book && !placing" class="take" type="button" :aria-label="t('roll.takeBackSong', { title: book.title })" :title="t('roll.takeBack')" @click="emit('takeBack', index)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6" /></svg></button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
/* Three books lie on their backs on the first board, in the order they have beside the piano. */
.slots { position: relative; display: flex; flex: none; margin: 0 -18px -44px; padding: 6px 32px 72px; align-items: center; gap: 18px; pointer-events: none; background: url('~/assets/roll/model/shelf-plank.webp') 0 -140px / 100% 300px no-repeat; }
h3 { flex: none; margin: 0; color: var(--lit-2); font: 500 13px var(--font); }
.placing h3 { color: var(--accent); }
ol { display: grid; min-width: 0; flex: 1; margin: 0; padding: 0; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; list-style: none; }
li { position: relative; display: flex; height: 46px; pointer-events: auto; align-items: center; justify-content: center; border-radius: 3px; color: var(--lit-2); font: 500 14px var(--serif); }
/* The rendered book is white, so its cloth can take the colour of the same book in the room. */
li:not(.empty)::before { content: ''; position: absolute; inset: 0; background: url('~/assets/roll/model/book-lying.webp') 0 0 / 100% 100%, var(--cloth); background-blend-mode: multiply; mask: url('~/assets/roll/model/book-lying.webp') 0 0 / 100% 100%; filter: brightness(1.18); }
.placing li, li.over { outline: 2px solid var(--accent); outline-offset: 2px; }
.spine { position: relative; overflow: hidden; width: 100%; height: 46px; padding: 6px 44px 0 34px; border: 0; background: transparent; color: #f3dfb4; font: 500 15px var(--serif); letter-spacing: .03em; text-align: left; text-overflow: ellipsis; text-shadow: 0 1px 1px #0009; white-space: nowrap; cursor: pointer; }
.empty .spine { padding: 0; text-align: center; }
.spine[aria-current=true] { color: #ffcf7d; }
.take { position: absolute; top: 6px; right: 22px; display: grid; width: 34px; height: 40px; padding: 0; place-items: center; border: 0; background: transparent; color: #f3dfb4b3; cursor: pointer; }
.take:hover { color: #fff3d6; }
.take svg { width: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 4px; }
@media (max-width: 760px) { .slots { margin-inline: -8px; padding-inline: 22px; } }
@media (max-width: 620px) {
  .slots { display: grid; gap: 6px; padding: 4px 8px 72px; background-position-y: -120px; }
  ol { gap: 8px; }
  .spine { padding: 6px 26px 0 14px; font-size: 13px; }
  .take { right: 0; width: 30px; }
}
</style>
