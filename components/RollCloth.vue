<script setup lang="ts">
import buttonHorn from '~/assets/roll/model/button-horn.webp'
import buttonRed from '~/assets/roll/model/button-red.webp'
import eyeletLit from '~/assets/roll/model/eyelet-lit.webp'
import eyeletMark from '~/assets/roll/model/eyelet-mark.webp'
import field from '~/assets/roll/model/field.webp'
import hem from '~/assets/roll/model/hem.webp'
import patch from '~/assets/roll/model/patch.webp'
import patchMadder from '~/assets/roll/model/patch-madder.webp'
import peg from '~/assets/roll/model/peg.webp'
import pin from '~/assets/roll/model/pin.webp'
import pleat from '~/assets/roll/model/pleat.webp'

/** A sheet of linen that hangs from a roller. What is written on it moves with it. */
const props = defineProps<{
  /** The cloth goes on below, wound on a second roller. */
  bolt: boolean
  /** How dark the room is, and how strongly the projector shines, from 0 to 1. */
  dark?: number
  beam?: number
}>()
const emit = defineEmits<{ /** The room beside the cloth was pressed. */ outside: [] }>()

const canvas = ref<HTMLCanvasElement>()
const stage = ref<HTMLElement>()
const sheet = ref<HTMLElement>()
const { failed, still, hung, calm, drop, remember, wind, lift, skip, light } = useRollCloth({ canvas, stage, sheet }, {
  bolt: props.bolt, pictures: [buttonHorn, buttonRed, eyeletLit, eyeletMark, field, hem, patch, patchMadder, peg, pin, pleat],
})
watch(() => [props.dark ?? 0, props.beam ?? 0] as const, ([dark, beam]) => light(dark, beam), { immediate: true })

/** Any key ends the movement, so nobody has to wait for it. */
function hurry(event: KeyboardEvent): void {
  if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(event.key)) skip()
}
/** A press that ends the movement must not close the page as well. Neither must a drag that began on the cloth and ended beside it. */
let outside = false
function press(event: PointerEvent): void {
  outside = event.target === event.currentTarget && (still.value || !hung.value)
  skip()
}
onMounted(() => window.addEventListener('keydown', hurry))
onBeforeUnmount(() => window.removeEventListener('keydown', hurry))
defineExpose({ still, hung, drop, remember, wind, lift, skip })
</script>

<template>
  <div ref="stage" class="roll-cloth" :class="{ still, hung, calm, flat: failed, bolt }" @pointerdown="press" @click.self="outside && emit('outside')">
    <canvas ref="canvas" aria-hidden="true" />
    <slot name="air" />
    <div ref="sheet" class="sheet" :inert="!still"><slot /></div>
  </div>
</template>

<style scoped>
/* The page says how much room the roller leaves above itself for the buttons in the corner. */
.roll-cloth { position: relative; display: grid; width: 100%; min-height: 100%; box-sizing: border-box; padding: var(--above) 0 var(--below); align-content: start; justify-items: center; --below: 58px; }
.roll-cloth:not(.hung) { visibility: hidden; opacity: 0; }
canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; pointer-events: none; }
.sheet { position: relative; box-sizing: border-box; width: min(100% - 176px, 940px); opacity: 0; }
.bolt .sheet { min-height: calc(100dvh - var(--above) - var(--below)); }
.still .sheet { opacity: 1; transition: opacity .18s; }
/* Without WebGL the same sheet stands still as one rendered picture. */
.flat canvas { display: none; }
.flat .sheet { border: 1px solid transparent; border-image: url('~/assets/roll/model/still.webp') 150 190 120 190 fill / 100px 127px 80px 127px / 67px 95px 43px 95px stretch; }
.calm .sheet { transition-duration: .3s; }
@media (max-width: 900px) { .sheet { width: calc(100% - 96px); } }
@media (max-width: 620px) {
  .roll-cloth { --below: 46px; }
  .sheet { width: calc(100% - 14px); }
  .flat .sheet { border-image-width: 60px 40px 48px; border-image-outset: 40px 30px 26px; }
}
@media (max-height: 480px) { .roll-cloth { --below: 40px; } }
</style>
