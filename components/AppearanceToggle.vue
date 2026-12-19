<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onBeforeUnmount, onMounted, ref, computed } from 'vue'
import { APPEARANCE_STORAGE_KEY, resolveAppearance, toggleAppearance, type Appearance } from '~/shared/ui/appearance'

const { t } = useI18n()

const appearance = ref<Appearance>('light')
const system = ref<Appearance>('light')
let media: MediaQueryList | undefined

const label = computed(() => appearance.value === 'dark' ? t('common.light') : t('common.dark'))

function readStored(): string | null {
  try { return localStorage.getItem(APPEARANCE_STORAGE_KEY) } catch { return null }
}

function writeStored(value: Appearance | null) {
  try {
    if (value) localStorage.setItem(APPEARANCE_STORAGE_KEY, value)
    else localStorage.removeItem(APPEARANCE_STORAGE_KEY)
  } catch { /* storage unavailable: the choice lasts for this page only */ }
}

function onSystemChange(event: MediaQueryListEvent) {
  system.value = event.matches ? 'dark' : 'light'
  appearance.value = resolveAppearance(readStored(), system.value)
}

function toggle() {
  const stored = toggleAppearance(appearance.value, system.value)
  writeStored(stored)
  const root = document.documentElement
  if (stored) root.dataset.theme = stored
  else delete root.dataset.theme
  appearance.value = stored ?? system.value
}

onMounted(() => {
  media = window.matchMedia?.('(prefers-color-scheme: dark)')
  system.value = media?.matches ? 'dark' : 'light'
  media?.addEventListener('change', onSystemChange)
  appearance.value = resolveAppearance(readStored(), system.value)
})

onBeforeUnmount(() => media?.removeEventListener('change', onSystemChange))
</script>

<template>
  <button class="preference-button appearance-toggle" type="button" :aria-label="label" :title="label" @click="toggle">
    <svg v-if="appearance === 'dark'" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </svg>
    <svg v-else viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </svg>
  </button>
</template>
