<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
defineProps<{ label: string, importing?: boolean, compact?: boolean, busy?: boolean }>()
</script>

<template>
  <button type="button" class="transfer" :class="{ glass: !compact, compact }"
    :aria-label="label" :aria-busy="Boolean(busy)" :title="compact ? t('common.export') : label">
    <span v-if="busy" class="spinner" role="status" :aria-label="importing ? t('transfer.importing') : t('transfer.exporting')" />
    <svg v-else viewBox="0 0 24 24" aria-hidden="true">
      <path :d="importing ? 'M12 3v12m-4.25-4.25L12 15l4.25-4.25' : 'M12 15V3m-4.25 4.25L12 3l4.25 4.25'" />
      <path d="M3.5 14v4.5a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V14" />
    </svg>
  </button>
</template>

<style scoped>
.transfer {
  display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; cursor: pointer;
  border-radius: 50%; color: var(--label); background: var(--glass-bg);
  box-shadow: inset 0 1px 0 var(--glass-highlight), inset 0 0 0 1px var(--glass-rim), 0 1px 3px #0000001a, 0 2px 8px #0000000f;
}
.transfer svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.transfer:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.transfer:disabled { cursor: default; opacity: .5; }
.transfer:not(:disabled):hover, .transfer[aria-expanded=true] { background: var(--glass-solid); }
.transfer:not(:disabled):active { background: var(--fill-2); }
.compact { width: 32px; height: 32px; color: var(--label-2); background: transparent; box-shadow: none; }
.compact svg { width: 17px; height: 17px; }
.compact:not(:disabled):hover, .compact[aria-expanded=true] { color: var(--label); background: var(--fill); }
.spinner { width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; }
@media (prefers-reduced-motion: no-preference) { .spinner { animation: spin .75s linear infinite; } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (pointer: coarse), (max-width: 720px) {
  .transfer { height: 44px; width: 44px; }
  .transfer svg { width: 21px; height: 21px; }
  .compact svg { width: 19px; height: 19px; }
  .compact:not(:disabled):hover, .compact[aria-expanded=true] { background: transparent; }
  .compact[aria-expanded=true] svg { background: var(--fill); border-radius: 50%; box-sizing: content-box; padding: 6px; }
}
</style>
