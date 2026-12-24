<script setup lang="ts">
import { wavePath } from '~/shared/roll/waveform'

/** Slices not recorded yet are undefined. `played` runs from 0 to 1. */
const props = defineProps<{ peaks: (number | undefined)[], played?: number }>()
const path = computed(() => wavePath(props.peaks))
</script>

<template>
  <svg class="wave" :viewBox="`0 0 ${peaks.length} 2`" preserveAspectRatio="none" aria-hidden="true">
    <path :d="path" />
    <path v-if="played" class="played" :d="path" :style="{ clipPath: `inset(0 ${100 - played * 100}% 0 0)` }" />
  </svg>
</template>

<style scoped>
.wave { position: absolute; inset: 8% 0; width: 100%; height: 84%; pointer-events: none; }
path { fill: none; stroke: currentColor; stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linecap: round; }
.played { stroke: var(--accent); }
</style>
