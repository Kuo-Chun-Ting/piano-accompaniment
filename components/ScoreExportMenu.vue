<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ScoreTransferButton from './ScoreTransferButton.vue'

const { t } = useI18n()

const props = defineProps<{ scoreTitle?: string, busy?: boolean, disabled?: boolean }>()
const emit = defineEmits<{ select: [format: 'pdf' | 'score'] }>()
const label = computed(() => props.scoreTitle ? t('transfer.exportTitle', { title: props.scoreTitle }) : t('common.export'))
const root = ref<HTMLElement>()
const menu = ref<HTMLElement>()
const expanded = ref(false)

function close(restoreFocus = false): void {
  expanded.value = false
  if (restoreFocus) root.value?.querySelector('button')?.focus()
}

function dismiss(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) close()
}

watch(expanded, (open, _, cleanup) => {
  if (!open) return
  document.addEventListener('pointerdown', dismiss)
  const closeOnResize = (): void => close()
  window.addEventListener('resize', closeOnResize)
  cleanup(() => {
    document.removeEventListener('pointerdown', dismiss)
    window.removeEventListener('resize', closeOnResize)
  })
})

async function toggle(): Promise<void> {
  if (expanded.value) return close()
  expanded.value = true
  await nextTick()
  if (!root.value || !menu.value) return
  const trigger = root.value.getBoundingClientRect()
  const { width, height } = menu.value.getBoundingClientRect()
  const below = (root.value.closest('.tile')?.getBoundingClientRect().bottom ?? trigger.bottom) + 6
  const top = below + height + 10 < window.innerHeight ? below : trigger.top - height - 4
  const left = Math.max(10, Math.min(window.innerWidth - width - 10, trigger.right - width))
  menu.value.style.left = `${left - trigger.left}px`
  menu.value.style.top = `${Math.max(6, top) - trigger.top}px`
  menu.value.querySelector('button')?.focus({ preventScroll: true })
}

function switchItem(): void {
  menu.value?.querySelector<HTMLButtonElement>('button:not(:focus)')?.focus()
}

function select(format: 'pdf' | 'score'): void {
  close(true)
  emit('select', format)
}
</script>

<template>
  <div ref="root" class="export-menu" @keydown.esc.stop="close(true)" @focusout="$event.relatedTarget && !root?.contains($event.relatedTarget as Node) && close()">
    <ScoreTransferButton :label="label" :title="t('common.export')" :compact="Boolean(scoreTitle)" :busy="busy" :disabled="disabled || busy"
      aria-haspopup="menu" :aria-expanded="expanded" @click="toggle" />
    <div v-if="expanded" ref="menu" class="options glass" role="menu" :aria-label="label"
      @keydown.down.prevent="switchItem" @keydown.up.prevent="switchItem" @keydown.tab="close(true)">
      <button type="button" role="menuitem" @click="select('pdf')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5H6A1.5 1.5 0 0 0 4.5 4v16A1.5 1.5 0 0 0 6 21.5h12a1.5 1.5 0 0 0 1.5-1.5V8.5l-6-6Z M13.5 2.5v5a1 1 0 0 0 1 1h5M8.5 12.5h7M8.5 16h5"/></svg>
        PDF
      </button>
      <button type="button" role="menuitem" :title="t('transfer.editable')" @click="select('score')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.7V6l11-2.6v11.9M9 9.6 20 7M9 17.7c0 2.8-6.4 3.9-6.4.8s6.4-4 6.4-.8Zm11-2.4c0 2.8-6.4 3.9-6.4.8s6.4-4 6.4-.8Z"/></svg>
        {{ t('common.score') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.export-menu { position: relative; }
.export-menu:has(.options) { z-index: 24; }
.options { position: absolute; display: grid; gap: 2px; padding: 5px; border-radius: 14px; width: 140px; background: var(--menu-bg); }
.options button { display: flex; align-items: center; gap: 10px; border: 0; border-radius: 9px; min-height: 35px; padding: 0 10px; color: inherit; font: 14px/1.15 var(--font); cursor: pointer; background: transparent; }
.options button:hover, .options button:focus-visible { background: var(--fill); outline: none; }
.options svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
@media (pointer: coarse), (max-width: 720px) {
  .options button { min-height: 44px; font-size: 15px; }
  .options { width: 152px; }
}
</style>
