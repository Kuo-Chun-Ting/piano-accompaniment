<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { parseVideo } from '~/shared/clip/selection'

/** Asks for one sound: a link or a file. */
const props = defineProps<{
  limits: { seconds: number, size: number }
  loading: boolean
  /** No new sound can be taken at the moment. */
  busy: boolean
  /** What went wrong with the link, and with the file. */
  linkError: string
  fileError: string
  /** An earlier recording is kept, so there is a way back to it. */
  canReturn: boolean
}>()
const link = defineModel<string>('link', { required: true })
const emit = defineEmits<{ load: [], invalid: [], edit: [], choose: [], back: [] }>()
const { t } = useI18n()
const root = ref<HTMLElement>()
const field = ref<HTMLInputElement>()
defineExpose({ focus, select: () => field.value?.select() })

/** A touch keyboard should not come up by itself, so there the page takes the focus and not its field. */
function focus(): void {
  const target = matchMedia('(pointer: coarse)').matches ? root.value : field.value
  target?.focus({ preventScroll: true })
}

/** Nothing happens to a link until it is sent. */
function send(): void {
  if (!link.value.trim()) return
  if (parseVideo(link.value.trim())) emit('load')
  else emit('invalid')
}
</script>

<template>
  <div ref="root" class="sources" role="group" tabindex="-1" :aria-label="t('roll.source')">
    <form novalidate @submit.prevent="send">
      <div class="field">
        <input ref="field" v-model="link" type="url" autocomplete="off" spellcheck="false" data-test="link" :aria-label="t('clip.paste')" :placeholder="t('clip.paste')"
          :aria-invalid="Boolean(props.linkError)" @input="emit('edit')">
        <span v-if="loading" class="spinner" aria-hidden="true" />
      </div>
      <button data-test="load" :disabled="busy || loading || !link.trim()">{{ t('clip.load') }}</button>
    </form>
    <p v-if="loading" role="status" class="unseen">{{ t('clip.loading') }}</p>
    <p v-if="linkError" role="alert" class="error">{{ t('clip.' + linkError) }}</p>
    <button type="button" class="wav" data-test="wav" :disabled="busy" @click="emit('choose')">{{ t('roll.wav') }}</button>
    <p class="hint">{{ t('transcription.limits', limits) }}</p>
    <p v-if="fileError" role="alert" class="error">{{ t('errors.' + fileError, limits) }}</p>
    <button v-if="canReturn" type="button" class="quiet" @click="emit('back')">{{ t('common.back') }}</button>
  </div>
</template>

<style scoped>
.sources { display: grid; width: min(100%, 520px); gap: 20px; outline: none; }
form { display: flex; margin-bottom: 4px; align-items: center; gap: 14px; }
form button { flex: none; }
.field { position: relative; min-width: 0; flex: 1; }
.field:has(.spinner) input { padding-right: 52px; }
input { box-sizing: border-box; width: 100%; min-height: 64px; padding: 0 24px; border: 1px solid transparent; border-image: url('~/assets/roll/model/field.webp') 72 / 24px / 8px round repeat; background: #fffaf02b; color: inherit; font: 400 17px var(--font); }
input::placeholder { color: #5e4631; }
/* Cloth gives way a little under a finger. */
.sources input:focus { outline: 2px solid #8a3a10; outline-offset: -4px; border-radius: 5px; box-shadow: inset 0 4px 10px #3c220f40; }
.spinner { position: absolute; top: 22px; right: 20px; width: 20px; height: 20px; box-sizing: border-box; border: 2px solid #7a2c22; border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.hint { color: #59422d; font-size: 13px; }
.quiet { justify-self: start; }
@media (max-width: 620px) {
  form { gap: 10px; }
  input { padding-inline: 14px; }
}
</style>
