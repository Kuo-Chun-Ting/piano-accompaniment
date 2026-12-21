<script setup lang="ts">
defineProps<{ playing: boolean }>()
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path v-if="playing" d="M8 6v12M16 6v12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" />
    <path v-else d="M9 5.8a.8.8 0 0 0-1.2.7v11a.8.8 0 0 0 1.2.7l9-5.5a.8.8 0 0 0 0-1.4Z" fill="currentColor" />
  </svg>
</template>
