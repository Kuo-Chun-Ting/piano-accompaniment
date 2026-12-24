<script setup lang="ts">
import { holeRect, type RollPlace } from '~/shared/roll/rollGeometry'
import type { Hole } from '~/shared/roll/rollNotes'

/** The roll without 3D, from the same rendered paper. */
const props = defineProps<{ holes: Hole[], beat: number, place: RollPlace }>()

const PAPER_TILE = 300
const punched = computed(() => props.holes.flatMap(hole => {
  const rect = holeRect(hole, props.beat, props.place)
  if (!rect) return []
  const { x, y } = props.place.paper
  return [{
    id: hole.id, hand: hole.staff, on: hole.start <= props.beat && props.beat < hole.end,
    style: { left: rect.x - x + 'px', top: rect.y - y + 'px', width: rect.width + 'px', height: rect.height + 'px' },
  }]
}))
const paper = computed(() => {
  const { x, y, width, height } = props.place.paper
  return { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px', backgroundPositionY: props.beat * props.place.beatPixels % PAPER_TILE + 'px' }
})
</script>

<template>
  <div class="roll-flat" aria-hidden="true" :style="paper">
    <i v-for="hole in punched" :key="hole.id" :class="{ on: hole.on }" :data-hand="hole.hand" :style="hole.style" />
  </div>
</template>

<style scoped>
.roll-flat { position: absolute; overflow: hidden; background: linear-gradient(#eadfc6b8, #eadfc6b8), url('~/assets/roll/model/paper.webp') 0 0 / 300px 300px; box-shadow: -8px 12px 30px #1a0f0855; }
i { position: absolute; border-radius: 99px; box-shadow: inset -2px 2px 2px #1a0f08a6; }
[data-hand=treble] { background: #6e3a10; }
[data-hand=bass] { background: #561b33; }
.on[data-hand=treble] { background: #ee8019; }
.on[data-hand=bass] { background: #c74375; }
</style>
