<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  LANGUAGE_STORAGE_KEY, browserLanguage, languageNames, resolveLanguage, storedLanguage, type Language,
} from '~/shared/ui/language'

const { locale, t } = useI18n()
useHead(() => ({ htmlAttrs: { lang: locale.value } }))

function syncLanguage(): void {
  const preferred = browserLanguage(navigator.languages)
  let stored: string | null = null
  try { stored = localStorage.getItem(LANGUAGE_STORAGE_KEY) } catch { /* storage unavailable */ }
  locale.value = resolveLanguage(stored, preferred)
}

function selectLanguage(selected: Language): void {
  close(true)
  const stored = storedLanguage(selected, browserLanguage(navigator.languages))
  locale.value = selected
  try {
    if (stored) localStorage.setItem(LANGUAGE_STORAGE_KEY, stored)
    else localStorage.removeItem(LANGUAGE_STORAGE_KEY)
  } catch { /* The selection lasts for this page only. */ }
}

// Match the prerendered English HTML until Vue has mounted.
onMounted(() => {
  syncLanguage()
  window.addEventListener('languagechange', syncLanguage)
})
onBeforeUnmount(() => window.removeEventListener('languagechange', syncLanguage))

const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const expanded = ref(false)

function close(restoreFocus = false): void {
  expanded.value = false
  if (restoreFocus) trigger.value?.focus({ preventScroll: true })
}

async function open(): Promise<void> {
  expanded.value = true
  await nextTick()
  menu.value?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
}

function step(direction: number): void {
  const items = Array.from(menu.value?.querySelectorAll('button') ?? [])
  const index = items.findIndex(item => item === document.activeElement)
  items[(index + direction + items.length) % items.length]?.focus()
}

watch(expanded, (visible, _, cleanup) => {
  if (!visible) return
  function dismiss(event: PointerEvent): void {
    if (!root.value?.contains(event.target as Node)) close()
  }
  document.addEventListener('pointerdown', dismiss)
  cleanup(() => document.removeEventListener('pointerdown', dismiss))
})
</script>

<template>
  <div ref="root" class="language" @keydown.esc.stop="close(true)"
    @focusout="$event.relatedTarget && !root?.contains($event.relatedTarget as Node) && close()">
    <button ref="trigger" type="button" class="preference-button" :aria-label="t('common.language')"
      :title="t('common.language')" aria-haspopup="menu" :aria-expanded="expanded"
      @click="expanded ? close() : open()" @keydown.down.prevent="open()" @keydown.up.prevent="open()">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.25" />
        <ellipse cx="12" cy="12" rx="4.1" ry="9.25" />
        <path d="M2.75 12h18.5" />
      </svg>
    </button>
    <div v-if="expanded" ref="menu" class="options glass" role="menu" :aria-label="t('common.language')"
      @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" @keydown.tab="close(true)">
      <button v-for="(name, code) in languageNames" :key="code" type="button" :lang="code"
        role="menuitemradio" tabindex="-1" :aria-checked="code === locale" @click="selectLanguage(code)">
        {{ name }}
        <svg v-if="code === locale" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m3 8.5 3.2 3.2L13 4.5" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.language { position: relative; display: flex; }
.options {
  position: absolute;
  top: calc(100% + 8px);
  right: 10px;
  display: grid;
  gap: 2px;
  width: 148px;
  padding: 5px;
  border-radius: 14px;
  background: var(--menu-bg);
}
.options button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  min-height: 35px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: inherit;
  font: 14px/1.2 var(--font);
  cursor: pointer;
}
.options button:hover, .options button:focus-visible { background: var(--fill); outline: none; }
.options svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media (pointer: coarse), (max-width: 720px) {
  .options { width: 156px; }
  .options button { min-height: 44px; font-size: 15px; }
}
</style>
