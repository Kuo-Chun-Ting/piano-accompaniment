<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  MAX_PLAYBACK_BPM,
  MIN_PLAYBACK_BPM,
  normalizePlaybackBpm,
} from '~/shared/audio/playbackTempo'

const { t } = useI18n()

const props = defineProps<{
  modelValue: number
  sourceBpm: number
  disabled: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [bpm: number]
}>()

function emitTempo(event: Event): void {
  const input = event.target as HTMLInputElement
  const bpm = Number.isFinite(input.valueAsNumber) ? normalizePlaybackBpm(input.valueAsNumber) : props.modelValue
  input.value = String(bpm)
  emit('update:modelValue', bpm)
}

function emitTempoWhileTyping(event: Event): void {
  const input = event.target as HTMLInputElement
  const bpm = input.valueAsNumber

  if (!Number.isInteger(bpm) || bpm < MIN_PLAYBACK_BPM || bpm > MAX_PLAYBACK_BPM) {
    return
  }

  emit('update:modelValue', bpm)
}
</script>

<template>
  <div class="tempo-control">
    <label for="playback-tempo">{{ t('playback.tempo') }}</label>
    <input
      id="playback-tempo"
      class="tempo-number"
      type="number"
      inputmode="numeric"
      :min="MIN_PLAYBACK_BPM"
      :max="MAX_PLAYBACK_BPM"
      :value="props.modelValue"
      :disabled="props.disabled"
      :title="t('playback.sourceTempo', { bpm: props.sourceBpm })"
      :aria-label="t('playback.bpm')"
      @input="emitTempoWhileTyping"
      @change="emitTempo"
      @keydown.enter="!$event.isComposing && ($event.currentTarget as HTMLInputElement).blur()"
    >
    <span>BPM</span>
  </div>
</template>

<style scoped>
.tempo-control {
  display: flex;
  min-height: 32px;
  align-items: center;
  gap: 4px;
  border-radius: 16px;
  background: var(--fill);
  padding: 0 12px 0 8px;
}
.tempo-control > label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.tempo-control:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.tempo-number {
  width: 30px;
  appearance: textfield;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--label);
  padding: 0;
  text-align: right;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.tempo-control > span { color: var(--label-2); font-size: 12px; }
input:disabled { cursor: wait; opacity: .55; }
.tempo-number::-webkit-inner-spin-button,
.tempo-number::-webkit-outer-spin-button { margin: 0; appearance: none; }
</style>
