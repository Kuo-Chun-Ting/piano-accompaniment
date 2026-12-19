<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { chroma } from '~/shared/arrangement/pitch'
import { tonicName, offsetForKey, targetKey, type ScoreTonality } from '~/shared/arrangement/transpose'

const { t } = useI18n()

const props = defineProps<{ source: ScoreTonality, modelValue: number, disabled: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [offset: number] }>()
const expanded = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const offsetLabel = computed(() => {
  const n = props.modelValue
  const offset = n < 0 ? '−' + Math.abs(n) : n > 0 ? '+' + n : '0'
  return t('key.offset', { offset }, Math.abs(n))
})
const options = computed(() => {
  const key = props.source.key
  return key ? Array.from({ length: 12 }, (_, tonic) => ({
    tonic,
    name: t('key.' + key.mode, { name: tonicName(targetKey(key, tonic)) }),
    offset: offsetForKey(props.source, tonic),
  })) : []
})
const current = computed(() => props.source.key && options.value[chroma(props.source.key.tonic + props.modelValue)])
function close(returnFocus = false) {
  expanded.value = false
  if (returnFocus) trigger.value?.focus()
}
function select(offset: number | undefined) {
  if (offset === undefined) return
  emit('update:modelValue', offset)
  close(true)
}
function dismiss(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close()
}
watch(() => props.source, () => close())
onMounted(() => document.addEventListener('pointerdown', dismiss))
onBeforeUnmount(() => document.removeEventListener('pointerdown', dismiss))
</script>

<template>
  <div ref="root" class="key-control" @keydown.esc.stop="close(true)" @focusout="!root?.contains($event.relatedTarget as Node) && close()">
    <button ref="trigger" class="key-trigger" type="button" :aria-label="t('key.score')" :aria-expanded="expanded"
      :disabled="disabled" @click="expanded = !expanded">
      <span>{{ t('key.key') }}</span> {{ current?.name ?? (modelValue ? offsetLabel : t('key.original')) }} <i aria-hidden="true" />
    </button>
    <div v-if="expanded" class="key-panel glass" role="group" :aria-label="t('key.transpose')">
      <div class="stepper">
        <button type="button" :aria-label="t('key.down')" :disabled="modelValue <= source.minOffset || disabled"
          @click="emit('update:modelValue', modelValue - 1)">−</button>
        <output aria-live="polite">{{ offsetLabel }}</output>
        <button type="button" :aria-label="t('key.up')" :disabled="modelValue >= source.maxOffset || disabled"
          @click="emit('update:modelValue', modelValue + 1)">+</button>
      </div>
      <div v-if="source.key" class="options">
        <button v-for="option in options" :key="option.tonic" type="button"
          :aria-label="option.name" :aria-pressed="current?.tonic === option.tonic" :disabled="option.offset === undefined || disabled"
          @click="select(option.offset)">
          <span class="check" aria-hidden="true">{{ current?.tonic === option.tonic ? '✓' : '' }}</span>
          <span>{{ option.name }}<small v-if="option.tonic === source.key.tonic">{{ source.estimated ? t('key.estimated') : t('key.original') }}</small></span>
        </button>
      </div>
      <template v-else>
        <p>{{ t('key.uncertain') }}</p>
        <button v-if="modelValue" type="button" @click="select(0)">{{ t('key.reset') }}</button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.key-control { position: relative; flex-shrink: 0; font-size: 13px; color: var(--label); }
button { font: inherit; color: inherit; cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.key-trigger { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border: 0; border-radius: 16px; background: var(--fill); }
.key-trigger:not(:disabled):hover { background: var(--fill-2); }
.key-trigger span, small, p { color: var(--label-2); }
.key-trigger i { width: 5px; height: 5px; margin-left: 2px; border: solid var(--label-2); border-width: 0 1.5px 1.5px 0; transform: translateY(-1px) rotate(45deg); }
.key-panel { position: absolute; z-index: 10; top: calc(100% + 8px); right: 0; width: 272px; max-height: min(65vh, 420px); overflow: auto; padding: 6px; border-radius: 16px; background: var(--menu-bg); }
.key-panel button { background: transparent; border: 0; border-radius: 8px; min-height: 32px; }
.key-panel button:not(:disabled):hover { background: var(--fill); }
.stepper { display: flex; align-items: center; justify-content: space-between; padding: 2px 2px 6px; margin-bottom: 4px; border-bottom: 1px solid var(--separator); }
.stepper button { width: 32px; height: 32px; border-radius: 50%; background: var(--fill); font-size: 17px; }
.stepper button:not(:disabled):hover { background: var(--fill-2); }
output { font-variant-numeric: tabular-nums; font-weight: 500; }
.options { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding-top: 2px; }
.options button { display: flex; align-items: center; gap: 6px; padding: 5px 8px 5px 6px; text-align: left; }
.options button[aria-pressed="true"] { background: var(--accent-tint); }
.check { width: 12px; color: var(--accent); font-weight: 700; }
small { display: block; font-size: 11px; }
@media (max-width: 620px) {
  .key-control { position: static; }
  .key-trigger { padding: 0 10px; }
  .key-trigger span { display: none; }
  .key-panel { top: calc(100% + 4px); left: 8px; right: auto; max-width: calc(100% - 30px); }
}
</style>
