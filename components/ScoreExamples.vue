<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { scoreExamples, type ExamplePreview, type ScoreExample } from '~/shared/score-library/scoreExamples'
import { uploadWavError, WAV_HEADER_BYTES } from '~/shared/audio-transcription/uploadWav'
import { formatDuration } from '~/shared/ui/elapsedTime'

const { t } = useI18n()

const props = defineProps<{ initialFocus: 'back' | ScoreExample['slug'] }>()
const emit = defineEmits<{ back: []; select: [preview: ExamplePreview] }>()
const picker = ref<HTMLElement | null>(null)
const loading = ref('')
const failed = ref(false)
let request: AbortController | undefined

onMounted(() => {
  picker.value?.querySelector<HTMLButtonElement>(`[data-choice="${props.initialFocus}"]`)?.focus()
})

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
  <section ref="picker" class="examples" aria-labelledby="examples-title" @keydown.esc.stop.prevent="emit('back')">
    <header>
      <button type="button" data-choice="back" @click="emit('back')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        {{ t('common.back') }}
      </button>
      <h2 id="examples-title">{{ t('examples.try') }}</h2>
    </header>
    <div id="score-examples">
      <button v-for="item in scoreExamples" :key="item.slug" type="button" class="pick" :data-choice="item.slug"
        :disabled="loading === item.slug" @click="select(item)">
        {{ t('examples.' + item.slug) }}
        <span aria-live="polite">{{ loading === item.slug ? t('examples.loading') : formatDuration(item.seconds) }}</span>
      </button>
      <p v-if="failed" role="alert">{{ t('examples.failed') }}</p>
      <a href="/examples/credits.html" target="_blank" rel="noreferrer">{{ t('examples.credits') }}</a>
    </div>
  </section>
</template>

<style scoped>
.examples { padding: 12px 22px; text-align: center; }
header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; margin-bottom: 5px; }
h2 { margin: 0; font-size: 17px; letter-spacing: -.02em; }
button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 0; border: 0; background: transparent; cursor: pointer; font: inherit; font-weight: 500; color: var(--label); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
header button { width: auto; justify-self: start; margin-left: -5px; gap: 2px; font-size: 14px; color: var(--accent); }
header svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; fill: none; }
.pick { min-height: 54px; justify-content: space-between; padding: 0 3px; font-size: 15px; text-align: left; }
.pick + .pick { border-top: 1px solid var(--separator); }
.pick span { color: var(--label-2); font-size: 13px; font-weight: 400; font-variant-numeric: tabular-nums; }
.pick:disabled { cursor: progress; }
.pick:active { background: var(--fill); }
@media (hover: hover) { .pick:hover { background: var(--fill); } }
a { display: inline-block; padding: 8px; color: var(--label-2); font-size: 12px; text-underline-offset: 2px; }
p { color: var(--danger); font-size: 13px; margin: 4px 0; }
</style>
