<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ title: string, busy: boolean, beside: boolean }>()
const emit = defineEmits<{ rename: [], remove: [], place: [], takeBack: [], export: [format: 'pdf' | 'score'] }>()
const { t } = useI18n()
const root = ref<HTMLElement>()
const menu = ref<HTMLElement>()
const place = shallowRef<{ top: string, left: string }>()

function dismiss(event: Event): void {
  if (!(event.target instanceof Node) || !root.value?.contains(event.target)) close()
}
function close(restoreFocus = false): void {
  place.value = undefined
  document.removeEventListener('pointerdown', dismiss)
  document.removeEventListener('scroll', dismiss, true)
  if (restoreFocus) root.value?.querySelector('button')?.focus()
}
onBeforeUnmount(close)

async function open(): Promise<void> {
  place.value = { top: '0', left: '0' }
  await nextTick()
  const button = root.value!.getBoundingClientRect()
  const { width, height } = menu.value!.getBoundingClientRect()
  const below = button.bottom + 4
  const top = below + height + 8 < window.innerHeight ? below : button.top - height - 4
  place.value = { top: Math.max(8, top) + 'px', left: Math.max(8, button.right - width) + 'px' }
  menu.value!.querySelector('button')?.focus({ preventScroll: true })
  document.addEventListener('pointerdown', dismiss)
  document.addEventListener('scroll', dismiss, true)
}

function step(direction: number): void {
  const items = [...menu.value!.querySelectorAll('button')]
  const index = items.findIndex(item => item === document.activeElement)
  items[(index + direction + items.length) % items.length]?.focus()
}

function choose(action: () => void): void {
  close(true)
  action()
}
</script>

<template>
  <div ref="root" class="song-menu" @keydown.esc.stop="close(true)">
    <button type="button" class="more" :disabled="busy" :aria-label="t('roll.more', { title })" aria-haspopup="menu" :aria-expanded="Boolean(place)" @click="place ? close() : open()">
      <span v-if="busy" class="spinner" role="status" :aria-label="t('transfer.exporting')" />
      <svg v-else viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
    </button>
    <div v-if="place" ref="menu" class="items" role="menu" :aria-label="t('roll.more', { title })" :style="place"
      @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" @keydown.tab="close(true)">
      <button type="button" role="menuitem" data-test="place" @click="choose(() => emit('place'))">{{ t('roll.place') }}</button>
      <button v-if="beside" type="button" role="menuitem" data-test="take-back" @click="choose(() => emit('takeBack'))">{{ t('roll.takeBack') }}</button>
      <button type="button" role="menuitem" data-test="rename" @click="choose(() => emit('rename'))">{{ t('library.rename') }}</button>
      <button type="button" role="menuitem" data-test="export-pdf" @click="choose(() => emit('export', 'pdf'))">{{ t('common.export') }} PDF</button>
      <button type="button" role="menuitem" data-test="export-score" :title="t('transfer.editable')" @click="choose(() => emit('export', 'score'))">{{ t('roll.exportScore') }}</button>
      <button type="button" role="menuitem" class="danger" data-test="delete" @click="choose(() => emit('remove'))">{{ t('common.delete') }}</button>
    </div>
  </div>
</template>

<style scoped>
button { border: 0; background: transparent; color: inherit; font: 14px var(--font); cursor: pointer; }
.more { display: grid; width: 36px; height: 36px; padding: 0; place-items: center; border-radius: 50%; color: var(--lit-2); }
.more:hover, .more[aria-expanded=true] { background: var(--veil-2); color: var(--lit); }
.more svg { width: 18px; fill: currentColor; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.items { position: fixed; z-index: 60; display: grid; min-width: 148px; padding: 5px; border-radius: 12px; background: var(--menu-bg); box-shadow: var(--glass-shadow); color: var(--label); }
.items button { min-height: 36px; padding: 0 12px; border-radius: 8px; text-align: left; }
.items button:hover, .items button:focus-visible { outline: none; background: var(--fill); }
.items .danger { color: var(--danger); }
.spinner { width: 15px; height: 15px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (pointer: coarse) { .more { width: 44px; height: 44px; } .items button { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
