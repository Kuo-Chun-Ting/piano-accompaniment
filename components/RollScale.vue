<script setup lang="ts">
import { scaleMarks } from '~/shared/roll/clipScale'
import { formatElapsedTime } from '~/shared/ui/elapsedTime'

/** The sewn tuck that holds the pegs, with the scale printed on it. It lies under the timeline. */
const props = defineProps<{ duration: number }>()
const scale = ref<HTMLElement>()
const width = ref(0)
const marks = computed(() => scaleMarks(props.duration, width.value))

let sizes: ResizeObserver | undefined
onMounted(() => {
  sizes = new ResizeObserver(([entry]) => { if (entry) width.value = entry.contentRect.width })
  sizes.observe(scale.value!)
})
onBeforeUnmount(() => sizes?.disconnect())
</script>

<template>
  <div class="roll-scale" aria-hidden="true">
    <span class="tuck" />
    <div ref="scale" class="scale">
      <small v-for="mark in marks" :key="mark" :style="{ left: mark / duration * 100 + '%' }">{{ formatElapsedTime(mark) }}</small>
    </div>
  </div>
</template>

<style scoped>
.roll-scale { position: relative; height: 46px; pointer-events: none; }
.tuck { position: absolute; inset: -14px calc(-1 * var(--bleed, 0px)); background: url('~/assets/roll/model/pleat.webp') 50% 0 / 132px 74px repeat-x; }
.scale { position: absolute; inset: 0 var(--peg-room, 0px); }
small { position: absolute; bottom: 4px; padding-left: 4px; border-left: 1px solid #5b4029a6; color: #5b4029; font: 500 10px/12px var(--font); font-variant-numeric: tabular-nums; }</style>
