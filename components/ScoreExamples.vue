<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { scoreExamples, type ExamplePreview, type ScoreExample } from '~/shared/score-library/scoreExamples'
import { uploadWavError, WAV_HEADER_BYTES } from '~/shared/audio-transcription/uploadWav'
import { formatElapsedTime } from '~/shared/ui/elapsedTime'

const { t } = useI18n()

const emit = defineEmits<{ select: [preview: ExamplePreview] }>()
const expanded = ref(false)
const loading = ref('')
const failed = ref(false)
let request: AbortController | undefined

function cancel(): void {
  request?.abort()
  loading.value = ''
  failed.value = false
}
onBeforeUnmount(cancel)

async function select(example: ScoreExample): Promise<void> {
  cancel()
  request = new AbortController()
  const { signal } = request
  loading.value = example.slug
  try {
    const audio = await $fetch<Blob>(`/examples/${example.slug}.wav`, { responseType: 'blob', signal, retry: false })
    const header = new Uint8Array(await audio.slice(0, WAV_HEADER_BYTES).arrayBuffer())
    if (signal.aborted) return
    if (uploadWavError(header, audio.size)) throw new Error('Invalid recording')
    emit('select', { ...example, file: new File([audio], example.title + '.wav', { type: 'audio/wav' }) })
  } catch {
    if (!signal.aborted) failed.value = true
  } finally {
    if (!signal.aborted) loading.value = ''
  }
}
</script>

<template>
  <div class="examples">
    <button type="button" class="toggle" aria-controls="score-examples" :aria-expanded="expanded" @click="cancel(); expanded = !expanded">
      {{ t('examples.try') }}
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
    </button>
    <div v-show="expanded" id="score-examples">
      <button v-for="item in scoreExamples" :key="item.slug" type="button" class="pick"
        :disabled="loading === item.slug" @click="select(item)">
        {{ t('examples.' + item.slug) }}
        <span aria-live="polite">{{ loading === item.slug ? t('examples.loading') : formatElapsedTime(item.seconds) }}</span>
      </button>
      <p v-if="failed" role="alert">{{ t('examples.failed') }}</p>
      <a href="/examples/credits.html" target="_blank" rel="noreferrer">{{ t('examples.credits') }}</a>
    </div>
  </div>
</template>

<style scoped>
.examples { margin: 0 22px; text-align: center; }
button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 0; border: 0; background: transparent; cursor: pointer; font: inherit; font-weight: 500; color: var(--label); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.toggle { justify-content: center; font-size: 14px; color: var(--label-2); border-radius: 12px; }
.toggle svg { width: 13px; height: 13px; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; fill: none; }
.toggle[aria-expanded=true] svg { transform: rotate(180deg); }
.toggle:hover, .toggle[aria-expanded=true] { color: var(--label); }
.pick { min-height: 50px; justify-content: space-between; font-size: 15px; text-align: left; border-top: 1px solid var(--separator); }
.pick span { color: var(--label-2); font-size: 13px; font-weight: 400; font-variant-numeric: tabular-nums; }
.pick:disabled { cursor: progress; }
.pick:active, .toggle:active { background: var(--fill); }
@media (hover: hover) { .pick:hover { background: var(--fill); } }
a { display: inline-block; padding: 8px; color: var(--label-2); font-size: 12px; text-underline-offset: 2px; }
p { color: var(--danger); font-size: 13px; margin: 4px 0; }
</style>
