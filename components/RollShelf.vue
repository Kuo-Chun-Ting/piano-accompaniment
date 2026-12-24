<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { TransferConfirmation } from '~/composables/useScoreTransfers'
import type { ScoreDocumentSummary } from '~/shared/score-library/scoreDocument'
import { createExampleId, isExampleId, scoreExamples, type ScoreExample } from '~/shared/score-library/scoreExamples'
import { placeBook, type Slots } from '~/shared/roll/rollPlaces'
import { findScores, sortScores, type ShelfOrder, type Strip } from '~/shared/roll/rollShelf'
import { formatScoreTime } from '~/shared/ui/scoreTime'
import RollBook from './RollBook.vue'
import RollSlots from './RollSlots.vue'
import ScoreTransferButton from './ScoreTransferButton.vue'

const props = defineProps<{
  scores: ScoreDocumentSummary[]
  current?: string
  slots: Slots
  openedAt: Record<string, number>
  persistent: boolean
  now?: Date
  transcription?: { title: string, label: string }
  locked?: boolean
  progress?: 'Import' | 'Export' | { id: string }
  confirmation?: TransferConfirmation
  transferError?: string
  readStrip: (score: ScoreDocumentSummary) => Promise<Strip | undefined>
}>()
const emit = defineEmits<{
  select: [id: string], play: [id: string], open: [id: string, mode: 'read' | 'edit'], openExample: [example: ScoreExample], create: [], close: []
  rename: [id: string, title: string], remove: [id: string], arrange: [slots: Slots]
  importFile: [file: File], exportLibrary: [], exportCard: [id: string, format: 'pdf' | 'score']
  confirmTransfer: [], cancelTransfer: [], clearError: []
}>()
const { t, locale } = useI18n()

const query = ref('')
const order = ref<ShelfOrder>('recent')
const search = ref<HTMLInputElement>()
const picker = ref<HTMLInputElement>()
const dialog = ref<HTMLDialogElement>()
const removing = shallowRef<ScoreDocumentSummary>()
/** The book that is waiting for a place beside the piano. */
const placing = ref<string>()
const root = ref<HTMLElement>()
defineExpose({
  focusSearch: () => search.value?.focus({ preventScroll: true }),
  /** A touch keyboard should not come up by itself, so the shelf takes the focus and not its search field. */
  focus: () => { if (!root.value?.contains(document.activeElement)) root.value?.focus({ preventScroll: true }) },
})

const fileLocked = computed(() => Boolean(props.locked || props.progress))
const books = computed(() => props.slots.map(id => props.scores.find(score => score.id === id) ?? null))
const found = computed(() => sortScores(findScores(props.scores, query.value), order.value, props.openedAt, locale.value))
const own = computed(() => found.value.filter(score => !isExampleId(score.id)))
const examples = computed(() => found.value.filter(score => isExampleId(score.id)))
/** An example that was removed, or has not been downloaded, can still be opened from here. */
const waiting = computed(() => findScores([...scoreExamples], query.value)
  .filter(({ slug }) => !props.scores.some(score => score.id === createExampleId(slug))))
const readers = computed(() => new Map(props.scores.map(score => [score.id, reader(score)])))

// A song is read again only after it has changed.
const kept = new Map<string, () => Promise<Strip | undefined>>()
function reader(score: ScoreDocumentSummary): () => Promise<Strip | undefined> {
  const key = score.id + score.updatedAt
  if (!kept.has(key)) kept.set(key, () => props.readStrip(score))
  return kept.get(key)!
}

const question = computed(() => {
  if (removing.value) return { title: t('library.deleteConfirm', { title: removing.value.title }), detail: t('library.deleteHint'), action: t('common.delete') }
  if (!props.confirmation) return
  const { action, count, titles } = props.confirmation
  if (action === 'Export') return { title: count === 1 ? t('transfer.exportOne') : t('transfer.exportMany', { count }), detail: t('transfer.includes'), action: t('common.export') }
  return {
    title: count === 1 ? t('transfer.importTitle', { title: titles?.[0] }) : t('transfer.importMany', { count }),
    detail: props.scores.length ? t('transfer.keep') : count === 1 ? t('transfer.added') : titles?.join(' · ') + (count > 3 ? ' …' : ''),
    action: t('common.import'),
  }
})
watch(question, value => {
  if (value && !dialog.value?.open) dialog.value?.showModal()
  else if (!value) dialog.value?.close()
}, { flush: 'post' })

function answer(yes: boolean): void {
  const score = removing.value
  if (!score) return yes ? emit('confirmTransfer') : emit('cancelTransfer')
  removing.value = undefined
  if (yes) emit('remove', score.id)
}

function meta(score: ScoreDocumentSummary): string {
  const time = formatScoreTime(score.updatedAt, props.now ?? new Date(), locale.value, t)
  return score.hasDraft ? `${t('library.draft')} · ${time}` : time
}

function put(id: string | undefined, index: number): void {
  placing.value = undefined
  if (id) emit('arrange', placeBook(props.slots, id, index))
}
function takeBack(id: string | null | undefined): void {
  emit('arrange', props.slots.map(slot => slot === id ? null : slot))
}
/** Escape first gives up placing a book, and then closes the shelf. */
function escape(event: KeyboardEvent): void {
  if (!placing.value) return
  event.stopPropagation()
  placing.value = undefined
}

function onFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file && !fileLocked.value) emit('importFile', file)
}
</script>

<template>
  <aside ref="root" tabindex="-1" class="roll-shelf" :aria-label="t('common.scores')" @keydown.esc="escape">
    <i class="post" /><i class="post" />
    <header>
      <h2>{{ t('common.scores') }} <span class="count">{{ scores.length }}</span></h2>
      <input ref="search" v-model="query" type="search" autocomplete="off" :aria-label="t('roll.search')" :placeholder="t('roll.search')">
      <div class="order" role="group" :aria-label="t('roll.order')">
        <button v-for="item in (['recent', 'title'] as const)" :key="item" type="button" :data-test="'by-' + item" :aria-pressed="order === item" @click="order = item">{{ t('roll.' + item) }}</button>
      </div>
      <input ref="picker" type="file" hidden accept=".json,application/json" :disabled="fileLocked" @change="onFile">
      <ScoreTransferButton compact importing :label="t('common.import')" :busy="progress === 'Import'" :disabled="fileLocked"
        @click="emit('clearError'); picker?.click()" />
      <ScoreTransferButton v-if="scores.length" compact :label="t('common.export')" :title="t('transfer.exportAll')" :busy="progress === 'Export'"
        :disabled="Boolean(progress)" @click="emit('exportLibrary')" />
      <button v-if="transcription" class="working" type="button" @click="emit('create')"><span>{{ transcription.title }}</span><span role="status">{{ transcription.label }}</span></button>
      <button v-else class="create" type="button" :disabled="Boolean(progress)" @click="emit('create')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{{ t('library.new') }}</button>
      <button class="icon" type="button" data-test="close-shelf" :aria-label="t('common.close')" @click="emit('close')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M6 18L18 6" /></svg></button>
    </header>
    <p v-if="!persistent" class="note">{{ t('library.temporary') }}</p>
    <p v-if="transferError" role="alert" class="alert">
      {{ transferError }}
      <button class="icon" type="button" :aria-label="t('common.dismiss')" @click="emit('clearError')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M6 18L18 6" /></svg></button>
    </p>
    <RollSlots :books="books" :current="current" :placing="Boolean(placing)" @select="emit('select', $event)" @put="put(placing, $event)" @drop="put" @take-back="takeBack(slots[$event])" />
    <div class="scroll" :inert="Boolean(progress)">
      <template v-for="group in [{ name: 'mine', scores: own }, { name: 'examples', scores: examples }]" :key="group.name">
        <h3 v-if="group.scores.length || (group.name === 'examples' && waiting.length)">{{ t('roll.' + group.name) }}</h3>
        <ul v-if="group.scores.length || (group.name === 'examples' && waiting.length)">
          <RollBook v-for="score in group.scores" :key="score.id" :score="score" :meta="meta(score)" :current="score.id === current" :beside="slots.includes(score.id)"
            :busy="typeof progress === 'object' && progress.id === score.id" :read="readers.get(score.id)!"
            @select="emit('select', score.id)" @play="emit('play', score.id)" @open="emit('open', score.id, $event)" @rename="emit('rename', score.id, $event)"
            @remove="removing = score" @export="emit('exportCard', score.id, $event)" @place="placing = score.id" @take-back="takeBack(score.id)" />
          <template v-if="group.name === 'examples'">
            <li v-for="example in waiting" :key="example.slug" class="waiting">
              <button type="button" data-test="example" @click="emit('openExample', example)"><strong>{{ example.title }}</strong><span>{{ t('examples.' + example.slug) }}</span></button>
            </li>
          </template>
        </ul>
      </template>
      <p v-if="!found.length && !waiting.length" class="note none">{{ t('roll.none', { query: query.trim() }) }}</p>
    </div>
    <footer>
      <LanguageSelect /><AppearanceToggle />
      <a href="/examples/credits.html" target="_blank" rel="noreferrer">{{ t('examples.credits') }}</a>
      <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">Salamander Grand Piano · Alexander Holm · CC BY 3.0</a>
    </footer>
    <dialog ref="dialog" class="confirm" aria-labelledby="roll-question" @cancel.prevent="answer(false)" @click.self="answer(false)">
      <h2 id="roll-question">{{ question?.title }}</h2>
      <p>{{ question?.detail }}</p>
      <div>
        <button type="button" data-test="cancel" @click="answer(false)">{{ t('common.cancel') }}</button>
        <button type="button" :class="{ danger: removing }" data-test="confirm" @click="answer(true)">{{ question?.action }}</button>
      </div>
    </dialog>
  </aside>
</template>

<style scoped>
/* A walnut bookcase in both appearances, so everything in it is written for dark wood. */
.roll-shelf { position: relative; display: flex; outline: none; box-sizing: border-box; min-height: 0; flex-direction: column; gap: 10px; padding: 60px 52px 12px; border-radius: 3px; background: linear-gradient(#0c06033d, #0c060352), url('~/assets/roll/model/shelf-back.webp') 50% 0 / 720px 480px; box-shadow: 0 30px 90px #000c; color-scheme: dark; color: var(--lit); --lit: #f4e7d1; --lit-2: #cdb798; --veil: #150b0599; --veil-2: #f3e0c426; --edge: #f3e0c430; --page: #4a3020; --accent: #f0bf78; --sheet: #2a1d13; }
.roll-shelf::before { content: ''; position: absolute; inset: 0 -10px auto; height: 46px; background: url('~/assets/roll/model/shelf-crown.webp') 0 0 / 100% 100%; box-shadow: 0 10px 16px -6px #000a; }
/* The sides stand in front of the boards and behind nothing. */
.post { position: absolute; z-index: 1; top: 45px; bottom: 0; width: 34px; background: url('~/assets/roll/model/shelf-post.webp') 0 0 / 100% 100%; pointer-events: none; }
.post:first-child { left: 0; box-shadow: 9px 0 14px -4px #0009; }
.post:nth-child(2) { right: 0; box-shadow: 9px 0 14px -4px #0009; transform: scaleX(-1); }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
h2 { margin: 0 auto 0 0; font: 500 24px var(--serif); white-space: nowrap; }
.count { margin-left: 4px; color: var(--lit-2); font: 14px var(--font); font-variant-numeric: tabular-nums; }
button { border: 0; background: transparent; color: inherit; font: 14px var(--font); cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
input[type=search] { box-sizing: border-box; width: min(240px, 100%); min-height: 40px; padding: 0 14px; border: 0; border-radius: 20px; background: var(--veil); box-shadow: inset 0 2px 5px #0008, 0 1px 0 #f3e0c41f; color: inherit; font: 14px var(--font); }
input::placeholder { color: var(--lit-2); }
.order { display: flex; padding: 3px; border-radius: 20px; background: var(--veil); box-shadow: inset 0 2px 5px #0008, 0 1px 0 #f3e0c41f; }
.order button { min-height: 34px; padding: 0 12px; border-radius: 17px; color: var(--lit-2); font-size: 13px; }
.order [aria-pressed=true] { background: var(--page); color: var(--lit); box-shadow: 0 1px 3px #0002; }
svg { width: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.create, .working { display: flex; min-height: 40px; padding: 0 16px 0 12px; align-items: center; gap: 6px; border-radius: 20px; background: #8c3a26; box-shadow: 0 1px 0 #f3c9a042 inset, 0 2px 6px #0007; color: #fff1dc; font-weight: 600; }
.create:not(:disabled):hover, .working:hover { background: #a24630; }
.working span:first-child { overflow: hidden; max-width: 110px; text-overflow: ellipsis; white-space: nowrap; }
.working span + span { font-weight: 400; }
.icon { display: grid; width: 40px; height: 40px; flex: none; padding: 0; place-items: center; border-radius: 50%; }
.icon:hover { background: var(--veil-2); }
.note { margin: 0; color: var(--lit-2); font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.none { padding: 40px 0; text-align: center; }
.alert { display: flex; margin: 0; padding: 4px 4px 4px 14px; align-items: center; justify-content: space-between; border-radius: 10px; background: var(--danger-bg); color: var(--danger); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
.scroll { flex: 1; min-height: 0; margin: 0 -18px; padding: 0 18px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--veil-2) transparent; }
h3 { margin: 14px 0 0; color: var(--lit-2); font: 500 13px var(--font); }
/* Every row of books gets one board. */
ul { display: grid; margin: 0 -18px; padding: 0 18px; grid-template-columns: repeat(auto-fill, minmax(156px, 1fr)); grid-auto-rows: 300px; background: url('~/assets/roll/model/shelf-plank.webp') 0 0 / 100% 300px repeat-y; list-style: none; }
.waiting { width: 120px; margin: 0 auto; padding-top: 22px; }
.waiting button { display: grid; width: 120px; height: 168px; padding: 12px 8px; place-content: center; gap: 6px; border-radius: 2px; outline: 1px dashed #f3e0c45c; outline-offset: -1px; background: #150b0566; text-align: center; }
.waiting button:hover { background: #150b05a6; }
.waiting span { color: var(--lit-2); font-size: 12px; }
footer { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 11px; }
footer a { color: var(--lit-2); text-decoration: none; }
footer a:hover { text-decoration: underline; }
footer :deep(.preference-button) { display: grid; width: 34px; height: 34px; padding: 0; place-items: center; border: 0; border-radius: 50%; background: transparent; color: var(--lit-2); cursor: pointer; }
footer :deep(.preference-button:hover) { background: var(--veil-2); color: var(--lit); }
footer :deep(.preference-button svg) { width: 17px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.confirm { width: 320px; max-width: calc(100vw - 32px); box-sizing: border-box; padding: 22px 18px 16px; border: 0; border-radius: 18px; background: var(--glass-solid); color: var(--label); text-align: center; box-shadow: 0 20px 60px #0006; }
.confirm::backdrop { background: #0007; }
.confirm h2 { font: 600 16px/1.45 var(--font); white-space: normal; overflow-wrap: anywhere; }
.confirm p { margin: 6px 0 18px; color: var(--label-2); font-size: 13px; line-height: 1.5; }
.confirm div { display: flex; gap: 8px; }
.confirm button { min-height: 44px; flex: 1; border-radius: 22px; background: var(--fill); font-size: 15px; }
.confirm button + button { background: var(--accent-fill); color: #fff; font-weight: 600; }
.confirm .danger.danger { background: #c4281c; }
@media (max-width: 760px) {
  .roll-shelf { padding: 40px 18px 8px; border-radius: 0; }
  .roll-shelf::before { height: 28px; }
  .post { top: 27px; width: 10px; }
  header { position: relative; padding-right: 44px; }
  header > .icon { position: absolute; top: 0; right: -4px; }
  h2 { flex: 1 1 100%; }
  input[type=search] { flex: 1; min-width: 130px; font-size: 16px; }
  .scroll, ul { margin-inline: -8px; padding-inline: 8px; }
  ul { grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); }
}
/* A low screen has no height left for the list alone, so the whole bookcase scrolls under its top row. */
@media (max-height: 640px) {
  .roll-shelf { overflow-y: auto; padding-top: 0; background-attachment: local; }
  .roll-shelf::before, .post { display: none; }
  .scroll { flex: none; overflow: visible; }
  header { position: sticky; z-index: 2; top: 0; margin-inline: -18px; padding: 8px 62px 8px 18px; background: #2b1b10; box-shadow: 0 6px 12px -6px #000a; }
  header > .icon { position: absolute; top: 8px; right: 12px; }
}
@media (pointer: coarse) { .icon, footer :deep(.preference-button) { width: 44px; height: 44px; } .order button { min-height: 40px; } }
</style>
