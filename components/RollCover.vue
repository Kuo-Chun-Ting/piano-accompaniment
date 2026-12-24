<script setup lang="ts">
import type { Strip } from '~/shared/roll/rollShelf'
import RollStrip from './RollStrip.vue'

/** The first page of the score, inside the book. A song without one yet shows its notes instead. */
const props = defineProps<{ page?: Blob, read: () => Promise<Strip | undefined> }>()
const src = ref('')
watch(() => props.page, (page, _, onCleanup) => {
  const url = page && import.meta.client ? URL.createObjectURL(page) : ''
  src.value = url
  if (url) onCleanup(() => URL.revokeObjectURL(url))
}, { immediate: true })
</script>

<template>
  <span class="cover">
    <img v-if="src" :src="src" alt="" loading="lazy" draggable="false">
    <RollStrip v-else :read="read" />
  </span>
</template>

<style scoped>
.cover { position: relative; display: block; overflow: hidden; width: 100%; height: 100%; background: #f3ead9 url('~/assets/roll/model/paper.webp') 0 0 / 260px; box-shadow: inset 9px 0 12px -6px #3a241688; }
img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; mix-blend-mode: multiply; }
.cover :deep(.strip) { position: absolute; inset: 22% 8%; width: 84%; height: 56%; background: transparent; color-scheme: light; }
</style>
