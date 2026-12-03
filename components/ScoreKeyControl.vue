<script setup lang="ts">
import { chroma } from '~/shared/arrangement/pitch'
import { keyName, offsetForKey, targetKey, type ScoreTonality } from '~/shared/arrangement/transpose'

const props = defineProps<{ source: ScoreTonality, modelValue: number, disabled: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [offset: number] }>()
const expanded = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const offsetLabel = computed(() => {
  const n = props.modelValue
  return (n < 0 ? '−' + Math.abs(n) : n > 0 ? '+' + n : '0') + (Math.abs(n) === 1 ? ' semitone' : ' semitones')
})
const options = computed(() => {
  const key = props.source.key
  return key ? Array.from({ length: 12 }, (_, tonic) => ({
    tonic, name: keyName(targetKey(key, tonic)), offset: offsetForKey(props.source, tonic),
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
    <button ref="trigger" class="key-trigger" type="button" aria-label="Score key" :aria-expanded="expanded"
      :disabled="disabled" @click="expanded = !expanded">
      <span>Key</span> {{ current?.name ?? (modelValue ? offsetLabel : 'Original') }} <i aria-hidden="true" />
    </button>
    <div v-if="expanded" class="key-panel" role="group" aria-label="Transpose score">
      <div class="stepper">
        <button type="button" aria-label="Down one semitone" :disabled="modelValue <= source.minOffset || disabled"
          @click="emit('update:modelValue', modelValue - 1)">−</button>
        <output aria-live="polite">{{ offsetLabel }}</output>
        <button type="button" aria-label="Up one semitone" :disabled="modelValue >= source.maxOffset || disabled"
          @click="emit('update:modelValue', modelValue + 1)">+</button>
      </div>
      <div v-if="source.key" class="options">
        <button v-for="option in options" :key="option.tonic" type="button"
          :aria-label="option.name" :aria-pressed="current?.tonic === option.tonic" :disabled="option.offset === undefined || disabled"
          @click="select(option.offset)">
          <span class="check" aria-hidden="true">{{ current?.tonic === option.tonic ? '✓' : '' }}</span>
          <span>{{ option.name }}<small v-if="option.tonic === source.key.tonic">{{ source.estimated ? 'Original · estimated' : 'Original' }}</small></span>
        </button>
      </div>
      <template v-else>
        <p>Original key uncertain</p>
        <button v-if="modelValue" type="button" @click="select(0)">Reset to original</button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.key-control { position: relative; flex-shrink: 0; font-size: 12px; color: #29292c; }
button { font: inherit; color: inherit; cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible { outline: 2px solid #007aff; outline-offset: 1px; }
.key-trigger { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px; border: 1px solid #00000018; border-radius: 8px; background: #ffffffa8; }
.key-trigger span, small, p { color: #616168; }
.key-trigger i { width: 5px; height: 5px; border: solid currentColor; border-width: 0 1.4px 1.4px 0; transform: translateY(-1px) rotate(45deg); }
.key-panel { position: absolute; z-index: 10; top: calc(100% + 6px); right: 0; width: 260px; max-height: min(65vh, 420px); overflow: auto; padding: 6px; border: 1px solid #00000020; border-radius: 12px; background: #fbfbfc; box-shadow: 0 8px 24px #0002; }
.key-panel button { background: transparent; border: 0; border-radius: 6px; min-height: 32px; }
.key-panel button:not(:disabled):hover { background: #e9e9ed; }
.stepper { display: flex; align-items: center; justify-content: space-between; padding: 2px 4px 6px; border-bottom: 1px solid #ddd; }
.stepper button { width: 34px; font-size: 18px; }
output { font-variant-numeric: tabular-nums; }
.options { display: grid; grid-template-columns: 1fr 1fr; padding-top: 4px; }
.options button { display: flex; align-items: center; gap: 5px; padding: 5px; text-align: left; }
.check { width: 12px; }
small { display: block; font-size: 10px; }
@media (max-width: 620px) {
  .key-control { position: static; }
  .key-panel { top: calc(100% + 4px); left: 8px; right: auto; max-width: calc(100% - 30px); }
}
</style>
