<script setup lang="ts">
const paths = {
  shelf: 'M3 4h4v16H3z M9 4h3v16H9z M14 5l3-1 4 15-3 1z',
  add: 'M12 4v16M4 12h16',
  score: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14 M5 9l4 .4M5 12l4 .4M15 9.4l4-.4M15 12.4l4-.4',
  edit: 'M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20zM14 6l4 4M4 16l4 4',
  options: 'M3 7h4m4 0h10M3 17h10m4 0h4 M9 5a2 2 0 1 0 .001 4A2 2 0 0 0 9 5 M15 15a2 2 0 1 0 .001 4A2 2 0 0 0 15 15',
  reset: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M15 12a3 3 0 1 1 -6 0 3 3 0 1 1 6 0',
  stop: 'M7 6h10q1 0 1 1v10q0 1-1 1H7q-1 0-1-1V7q0-1 1-1z',
  play: 'M7 4l13 8-13 8z', pause:'M6 4h4v16H6z M14 4h4v16h-4z',
  lid:'M3 16h18v3H3z M3 16 20 5M18 7v9',
  close:'M5 5l14 14M19 5 5 19',
  sound:'M3 11h2v3H3zm5-4h2v10H8zm5-4h2v18h-2zm5 6h2v6h-2z',
  orbit:'M4 9C-3 16 7 20 17 17C26 14 22 7 12 7V4L8 7L12 10V7 M9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  walk:'M15 5a2 2 0 1 0 -4 0a2 2 0 1 0 4 0 M4 14L6 10L11 8L15 13L20 13 M11 9L10 15L14 17L15 22 M9 15L7 19L3 21',
  weather:'M7 18a4 4 0 0 1 0-8 5.6 5.6 0 0 1 11 1 3.5 3.5 0 0 1 0 7H7Z',
}
defineProps<{name:keyof typeof paths}>()
</script>
<template>
  <svg width="21" height="21" viewBox="0 0 24 24" :fill="name==='play'||name==='pause'||name==='stop'?'currentColor':'none'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" aria-hidden="true"><path :d="paths[name]"/></svg>
</template>
