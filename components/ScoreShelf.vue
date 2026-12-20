<script setup lang="ts">
import type { TransferConfirmation } from '~/composables/useScoreTransfers'
import { useI18n } from 'vue-i18n'
import type { ScoreDocumentSummary } from '~/shared/score-library/scoreDocument'
import { formatScoreTime } from '~/shared/ui/scoreTime'
import ScoreExportMenu from './ScoreExportMenu.vue'
import ScoreTransferButton from './ScoreTransferButton.vue'
import ProductIcon from './ProductIcon.vue'

const { t, locale } = useI18n()

/** `transcription` is the job in progress; the server transcribes one recording at a time. */
const props = defineProps<{
  scores: ScoreDocumentSummary[]
  persistent: boolean
  now?: Date
  transcription?: { title: string, label: string }
  locked?: boolean
  progress?: 'Import' | 'Export' | { id: string }
  confirmation?: TransferConfirmation
  transferError?: string
}>()
const emit = defineEmits<{
  newScore: []
  importFile: [file: File]
  exportLibrary: []
  exportCard: [id: string, format: 'pdf' | 'score']
  confirmTransfer: []
  cancelTransfer: []
  clearError: []
  open: [id: string], remove: [id: string], rename: [id: string, title: string], chooseFile: [file: File], showTranscription: []
}>()
const picker = ref<HTMLInputElement>()
const transferDialog = ref<HTMLDialogElement>()
const fileLocked = computed(() => Boolean(props.locked || props.progress))

watch(() => props.confirmation, value => {
  if (value) transferDialog.value?.showModal()
  else transferDialog.value?.close()
}, { flush: 'post' })

const confirmDialog = ref<HTMLDialogElement | null>(null)
const pending = shallowRef<ScoreDocumentSummary | null>(null)
const renameDialog = ref<HTMLDialogElement | null>(null)
const renameInput = ref<HTMLInputElement | null>(null)
const renaming = shallowRef<ScoreDocumentSummary | null>(null)
const name = ref('')
const thumbnails = shallowRef(new Map<string, string>())

watch(() => props.scores, scores => {
  revokeThumbnails()
  thumbnails.value = new Map(scores.flatMap(score => score.thumbnail ? [[score.id, URL.createObjectURL(score.thumbnail)]] : []))
}, { immediate: true })
onBeforeUnmount(revokeThumbnails)

function revokeThumbnails(): void {
  thumbnails.value.forEach(url => URL.revokeObjectURL(url))
}

const transferTitle = computed(() => {
  if (!props.confirmation) return ''
  const { action, count, titles } = props.confirmation
  if (action === 'Export') return count === 1 ? t('transfer.exportOne') : t('transfer.exportMany', { count })
  return count === 1 ? t('transfer.importTitle', { title: titles?.[0] }) : t('transfer.importMany', { count })
})

const transferDescription = computed(() => {
  if (!props.confirmation) return ''
  const { action, count, titles } = props.confirmation
  if (action === 'Export') return t('transfer.includes')
  if (props.scores.length) return t('transfer.keep')
  if (count === 1) return t('transfer.added')
  return titles?.join(' · ') + (count > 3 ? ' …' : '')
})

function timeLabel(score: ScoreDocumentSummary): string {
  return formatScoreTime(score.updatedAt, props.now ?? new Date(), locale.value, t)
}

function askToRemove(score: ScoreDocumentSummary): void {
  pending.value = score
  confirmDialog.value?.showModal()
}

function confirmRemove(): void {
  if (pending.value) emit('remove', pending.value.id)
  confirmDialog.value?.close()
}

async function askToRename(score: ScoreDocumentSummary): Promise<void> {
  renaming.value = score
  name.value = score.title
  await nextTick()
  renameDialog.value?.showModal()
  renameInput.value?.select()
}

function confirmRename(): void {
  const title = name.value.trim()
  if (title && renaming.value && title !== renaming.value.title) emit('rename', renaming.value.id, title)
  renameDialog.value?.close()
}

function onFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || fileLocked.value) return
  emit('importFile', file)
}

function onDrop(event: DragEvent): void {
  if (fileLocked.value || event.dataTransfer?.files.length !== 1) return
  const file = event.dataTransfer.files[0]!
  if (file.name.toLowerCase().endsWith('.json') || file.type === 'application/json') emit('importFile', file)
  else emit('chooseFile', file)
}
</script>

<template>
  <section class="score-shelf" :aria-label="t('common.scores')" @dragover.prevent @drop.prevent="onDrop">
    <header class="shelf-head">
      <h1>{{ t('common.scores') }}</h1>
      <div class="transfers">
        <input ref="picker" type="file" hidden accept=".json,application/json" :disabled="fileLocked" @change="onFile">
        <ScoreTransferButton compact importing :label="t('common.import')" :busy="progress === 'Import'" :disabled="fileLocked"
          @click="emit('clearError'); picker?.click()" />
        <ScoreTransferButton v-if="scores.length" compact :label="t('common.export')" :title="t('transfer.exportAll')" :busy="progress === 'Export'"
          :disabled="Boolean(progress)" @click="emit('exportLibrary')" />
      </div>
      <p v-if="!persistent">{{ t('library.temporary') }}</p>
    </header>
    <p v-if="transferError" role="alert" class="alert">
      {{ transferError }}
      <button type="button" :aria-label="t('common.dismiss')" @click="emit('clearError')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M6 18L18 6"/></svg>
      </button>
    </p>
    <ul v-if="scores.length || transcription" class="grid" :inert="Boolean(progress)">
      <li class="new-tile">
        <button type="button" class="new-score" :disabled="fileLocked" @click="emit('newScore')">
          <ProductIcon class="note-icon" />{{ t('library.new') }}
        </button>
      </li>
      <li v-if="transcription" class="tile transcription-tile">
        <button class="open" type="button" @click="emit('showTranscription')">
          <span class="sheet working"><ProductIcon class="note-icon" /></span>
          <span class="text">
            <span class="title">{{ transcription.title }}</span>
            <span class="meta">{{ transcription.label }}</span>
          </span>
        </button>
      </li>
      <li v-for="score in scores" :key="score.id" class="tile" data-test="score-tile">
        <button class="open" type="button" @click="emit('open', score.id)">
          <span class="sheet"><img v-if="thumbnails.get(score.id)" :src="thumbnails.get(score.id)" alt=""></span>
          <span class="text">
            <span class="title">{{ score.title }}</span>
            <span class="meta"><span v-if="score.hasDraft" class="draft">{{ t('library.draft') }} · </span>{{ timeLabel(score) }}</span>
          </span>
        </button>
        <button class="tile-action rename-score" type="button" :aria-label="t('library.renameTitle', { title: score.title })" :title="t('library.rename')" @click="askToRename(score)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6.5 3 3M5 19l1-4 9.5-9.5a2.1 2.1 0 0 1 3 3L9 18l-4 1Z" /></svg>
        </button>
        <button class="tile-action delete" type="button" :aria-label="t('library.deleteTitle', { title: score.title })" :title="t('library.deleteTitle', { title: score.title })" @click="askToRemove(score)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8m0-8-8 8" /></svg>
        </button>
        <ScoreExportMenu class="card-export" :score-title="score.title" :busy="typeof progress === 'object' && progress.id === score.id"
          @select="emit('exportCard', score.id, $event)" />
      </li>
    </ul>
    <dialog ref="confirmDialog" class="confirm" aria-labelledby="confirm-delete-title">
      <h2 id="confirm-delete-title">{{ t('library.deleteConfirm', { title: pending?.title ?? '' }) }}</h2>
      <p>{{ t('library.deleteHint') }}</p>
      <div class="dialog-actions">
        <button type="button" data-test="cancel-delete" @click="confirmDialog?.close()">{{ t('common.cancel') }}</button>
        <button type="button" class="danger" data-test="confirm-delete" @click="confirmRemove">{{ t('common.delete') }}</button>
      </div>
    </dialog>
    <dialog ref="renameDialog" class="confirm rename" aria-labelledby="rename-title">
      <form @submit.prevent="confirmRename">
        <h2 id="rename-title">{{ t('library.rename') }}</h2>
        <input ref="renameInput" v-model="name" :aria-label="t('library.name')">
        <div class="dialog-actions">
          <button type="button" @click="renameDialog?.close()">{{ t('common.cancel') }}</button>
          <button type="submit" class="primary" data-test="save-rename" :disabled="!name.trim()">{{ t('common.save') }}</button>
        </div>
      </form>
    </dialog>
    <dialog ref="transferDialog" class="confirm transfer-dialog" aria-labelledby="transfer-title"
      @cancel.prevent="emit('cancelTransfer')" @click.self="emit('cancelTransfer')">
      <h2 id="transfer-title">{{ transferTitle }}</h2>
      <p>{{ transferDescription }}</p>
      <div class="dialog-actions">
        <button type="button" class="cancel" @click="emit('cancelTransfer')">{{ t('common.cancel') }}</button>
        <button type="button" class="primary" @click="emit('confirmTransfer')">{{ confirmation?.action === 'Import' ? t('common.import') : t('common.export') }}</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.transfers { display: flex; gap: 4px; }
.transfers .transfer :deep(svg) { width: 18px; height: 18px; }
.transfers .transfer:not(:disabled):hover { background: var(--fill); color: var(--label-2); }
.alert { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: var(--danger-bg); color: var(--danger); font-size: 13px; padding: 6px 10px 6px 12px; border-radius: 12px; margin: 0 0 16px; line-height: 1.4; overflow-wrap: anywhere; }
.alert button { display: grid; place-items: center; min-width: 30px; height: 30px; border: 0; padding: 0; background: transparent; color: inherit; cursor: pointer; }
.alert svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
.score-shelf { width: min(1040px, 100%); margin: 0 auto; }
.shelf-head { display: flex; flex-wrap: wrap; align-items: center; column-gap: 12px; margin-bottom: 18px; }
.shelf-head h1 { margin: 0; font-size: 28px; font-weight: 700; letter-spacing: -.02em; }
.shelf-head p { flex-basis: 100%; margin: 0; color: var(--label-2); font-size: 13px; }
.new-score { position: relative; display: grid; place-items: center; align-content: center; gap: 12px; width: 100%; aspect-ratio: 3 / 4; padding: 0; border: 0; border-radius: 6px; background: var(--fill); color: var(--label); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; transition: background .15s; }
.new-score:hover { background: var(--fill-2); }
.new-score:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.new-score:disabled { opacity: .5; cursor: default; }
.note-icon { box-sizing: border-box; width: 44px; height: 48px; padding: 9px 10px; border-radius: 11px; background: var(--card); box-shadow: 0 1px 3px #0000001a; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 32px 28px; margin: 0 0 64px; padding: 0; list-style: none; }
.tile { position: relative; min-width: 0; }
.tile:not(.transcription-tile) { container-type: inline-size; }
.card-export { position: absolute; right: -5px; top: calc(100cqw * 4 / 3 + 4px); }
.tile:not(.transcription-tile) .text { padding-right: 34px; }
.tile:not(.transcription-tile) .open { grid-template-columns: minmax(0, 1fr); }
.open { display: grid; gap: 10px; width: 100%; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.sheet { position: relative; display: block; aspect-ratio: 3 / 4; overflow: hidden; border-radius: 6px; background: #fff; box-shadow: var(--paper-shadow); transition: transform .2s, box-shadow .2s; }
.sheet.working { display: grid; place-items: center; background: var(--fill); box-shadow: none; }
.sheet img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }
.open:hover .sheet { transform: translateY(-3px); box-shadow: var(--paper-shadow), 0 18px 36px light-dark(#0000001a, #00000099); }
.open:focus-visible { outline: none; }
.open:focus-visible .sheet { outline: 2px solid var(--accent); outline-offset: 3px; }
.text { display: grid; gap: 3px; padding: 0 2px; min-width: 0; }
.title { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.meta { color: var(--label-2); font-size: 12px; }
.draft { color: var(--label); }
.draft::before { content: ""; display: inline-block; width: 6px; height: 6px; margin: 0 5px 1px 0; border-radius: 50%; background: var(--accent); vertical-align: middle; }
.tile-action { position: absolute; top: 8px; right: 8px; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%; background: #ffffffd9; color: #3a3a3c; box-shadow: 0 1px 4px #00000026; opacity: 0; transition: opacity .15s; cursor: pointer; }
.tile-action svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.tile:hover .tile-action, .tile-action:focus-visible { opacity: 1; }
.rename-score { right: 44px; }
.rename-score:hover { color: #000; }
.delete:hover { color: #d70015; }
.confirm { width: 300px; padding: 20px 20px 16px; border: 0; border-radius: 16px; background: var(--card); color: var(--label); box-shadow: 0 20px 60px #00000040; text-align: center; }
.transfer-dialog { max-width: calc(100vw - 32px); overflow-wrap: anywhere; }
.confirm::backdrop { background: #0000004d; }
.confirm h2 { margin: 0 0 6px; font-size: 15px; overflow-wrap: anywhere; }
.confirm p { margin: 0 0 18px; color: var(--label-2); font-size: 13px; line-height: 1.45; }
.dialog-actions { display: flex; gap: 8px; }
.dialog-actions button { flex: 1; min-height: 40px; border: 0; border-radius: 20px; background: var(--fill); color: var(--label); font: inherit; font-size: 14px; cursor: pointer; }
.dialog-actions .danger { background: var(--danger); color: #fff; font-weight: 600; }
.dialog-actions .primary { background: var(--accent); color: #fff; font-weight: 600; }
.transfer-dialog .primary { background: var(--accent-fill); }
.dialog-actions .primary:disabled { opacity: .4; cursor: default; }
.rename h2 { margin-bottom: 14px; }
.rename input { box-sizing: border-box; width: 100%; min-height: 40px; margin-bottom: 18px; padding: 0 12px; border: 1px solid var(--separator); border-radius: 10px; background: var(--fill); color: var(--label); font: inherit; font-size: 14px; }
.rename input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
@media (pointer: coarse), (max-width: 720px) {
  .card-export { width: 44px; height: 44px; top: calc(100cqw * 4 / 3 - 3px); right: -8px; }
  .tile:not(.transcription-tile) .text { padding-right: 38px; }
  .shelf-head { column-gap: 8px; }
  .transfers { gap: 0; }
  .transfer-dialog button, .alert button { min-height: 44px; min-width: 44px; }
}
@media (pointer: coarse) {
  .tile-action { top: 4px; right: 4px; width: 44px; height: 44px; background: transparent; box-shadow: none; opacity: 1; }
  .tile-action svg { box-sizing: border-box; width: 30px; height: 30px; padding: 7px; border-radius: 50%; background: #ffffffd9; box-shadow: 0 1px 4px #00000026; }
  .rename-score { right: 44px; }
}
@media (max-width: 720px) {
  .grid { grid-template-columns: repeat(2, 1fr); gap: 24px 16px; }
  .shelf-head { margin-bottom: 14px; }
  .shelf-head h1 { font-size: 24px; }
}
@media (prefers-reduced-motion: reduce) { .sheet, .tile-action, .new-score { transition: none; } .open:hover .sheet { transform: none; } }
</style>
