<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ScoreDocumentSummary } from '~/shared/score-library/scoreDocument'
import type { Strip } from '~/shared/roll/rollShelf'
import RollCover from './RollCover.vue'
import RollPrint from './RollPrint.vue'
import RollSongMenu from './RollSongMenu.vue'

const props = defineProps<{
  score: ScoreDocumentSummary, meta: string, current: boolean, beside: boolean, busy: boolean, read: () => Promise<Strip | undefined>
}>()
const emit = defineEmits<{
  select: [], play: [], open: [mode: 'read' | 'edit'], rename: [title: string], remove: [], export: [format: 'pdf' | 'score'], place: [], takeBack: []
}>()
const { t } = useI18n()
const field = ref<HTMLInputElement>()
const renaming = ref(false)
const name = ref('')

async function startRename(): Promise<void> {
  renaming.value = true
  name.value = props.score.title
  await nextTick()
  field.value?.select()
}
function saveName(): void {
  if (!renaming.value) return
  renaming.value = false
  const title = name.value.trim()
  if (title && title !== props.score.title) emit('rename', title)
}
function lift(event: DragEvent): void {
  event.dataTransfer?.setData('text/x-score-id', props.score.id)
}
</script>

<template>
  <li class="book" data-test="song" :draggable="!renaming" @dragstart="lift">
    <button class="open" type="button" :aria-current="current" @click="emit('select')">
      <span class="volume">
        <RollCover :page="score.thumbnail" :read="read" />
        <RollPrint :id="score.id" class="front" :title="score.title" />
      </span>
      <span v-if="!renaming" class="title">{{ score.title }}</span>
      <span class="meta">{{ meta }}</span>
    </button>
    <form v-if="renaming" class="rename" @submit.prevent="saveName">
      <input ref="field" v-model="name" :aria-label="t('library.name')" @keydown.esc.stop="renaming = false" @blur="saveName">
    </form>
    <div class="acts">
      <button type="button" data-test="play" :aria-label="t('roll.playSong', { title: score.title })" :title="t('playback.play')" @click="emit('play')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z" fill="currentColor" /></svg></button>
      <button type="button" data-test="read" :aria-label="t('roll.readSong', { title: score.title })" :title="t('studio.read')" @click="emit('open', 'read')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C9.5 5 6.5 4.6 3.5 5.5v13c3-.9 6-.5 8.5 1 2.5-1.5 5.5-1.9 8.5-1v-13c-3-.9-6-.5-8.5 1zm0 0v13" /></svg></button>
      <button type="button" data-test="edit" :aria-label="t('roll.editSong', { title: score.title })" :title="t('studio.edit')" @click="emit('open', 'edit')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12z" /></svg></button>
      <RollSongMenu :title="score.title" :busy="busy" :beside="beside" @rename="startRename" @remove="emit('remove')" @export="emit('export', $event)"
        @place="emit('place')" @take-back="emit('takeBack')" />
    </div>
  </li>
</template>

<style scoped>
/* One row is 300 high in tools/roll/shelf.py. A book stands on its board at 190, and its name hangs below the board. */
.book { position: relative; width: 144px; height: 300px; box-sizing: border-box; margin: 0 auto; padding-top: 22px; }
.open { display: grid; width: 100%; height: 236px; padding: 0; align-content: start; border: 0; border-radius: 4px; background: transparent; color: inherit; font: 14px var(--font); text-align: left; cursor: pointer; }
.volume { position: relative; display: block; width: 120px; height: 168px; margin: 0 auto 32px; perspective: 700px; }
/* The binding, its leaves and its shadow. The page and the printed cover lie on top. */
.volume::before { content: ''; position: absolute; inset: -16px; background: url('~/assets/roll/model/book.webp') 0 0 / 100% 100%; }
.volume > :deep(*) { position: absolute; inset: 0; }
.front { transform-origin: 0 50%; border-radius: 1px 2px 2px 1px; box-shadow: 1px 1px 2px #0006; transition: transform .35s cubic-bezier(.3, .7, .2, 1), opacity .2s; }
@media (hover: hover) { .open:hover .front { transform: rotateY(-32deg); box-shadow: 10px 6px 16px #0007; } }
.open:focus-visible .front { transform: rotateY(-32deg); }
/* The book that is on the stand stands in the light. */
.open[aria-current=true] .volume::after { content: ''; position: absolute; z-index: -1; inset: -22px -26px -4px; background: radial-gradient(closest-side, #ffd89a99, #ffc87a4d 62%, #0000); }
.open[aria-current=true] .title { color: var(--accent); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.title { overflow: hidden; font-weight: 600; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.meta { overflow: hidden; color: var(--lit-2); font-size: 12px; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.rename { position: absolute; right: 0; bottom: 44px; left: 0; }
.rename input { width: 100%; min-height: 36px; box-sizing: border-box; padding: 0 10px; border: 0; border-radius: 6px; background: #f3e6cf; color: #2b1c10; font: 14px var(--font); }
.rename input:focus-visible { outline: 2px solid var(--accent); }
.acts { position: absolute; right: -6px; bottom: 4px; left: -8px; display: flex; align-items: center; }
.acts > :last-child { margin-left: auto; }
.acts > button { display: grid; width: 36px; height: 36px; padding: 0; place-items: center; border: 0; border-radius: 50%; background: transparent; color: var(--lit-2); cursor: pointer; }
.acts > button:hover { background: var(--veil-2); color: var(--lit); }
.acts svg { width: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
@media (pointer: coarse) { .acts > button { width: 38px; height: 44px; } .acts { bottom: -2px; } .acts :deep(.more) { width: 40px; } }
@media (prefers-reduced-motion: reduce) { .front { transition: none; } }
</style>
