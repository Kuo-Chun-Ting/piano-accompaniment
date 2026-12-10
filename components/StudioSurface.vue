<script setup lang="ts">
withDefaults(defineProps<{ as?: 'div' | 'header' }>(), { as: 'div' })
</script>

<template>
  <component :is="as" class="studio-surface glass"><slot /></component>
</template>

<style scoped>
.studio-surface { border-radius: 22px; }
</style>
