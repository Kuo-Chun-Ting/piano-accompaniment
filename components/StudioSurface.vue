<script setup lang="ts">
withDefaults(defineProps<{ as?: 'div' | 'header' }>(), { as: 'div' })
</script>

<template>
  <component :is="as" class="studio-surface"><slot /></component>
</template>

<style scoped>
.studio-surface {
  border: 1px solid #ffffffde;
  border-bottom-color: #d7d9de9c;
  border-radius: 20px;
  background: #f6f7f9;
  box-shadow: 0 10px 32px #20283a0d, 0 1px 3px #20283a0d, inset 0 1px 0 #fff;
}
@supports (backdrop-filter: blur(24px)) {
  .studio-surface {
    background: linear-gradient(145deg, #ffffffb3, #ffffff52);
    backdrop-filter: blur(24px) saturate(110%);
    -webkit-backdrop-filter: blur(24px) saturate(110%);
  }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .studio-surface { background: #f6f7f9; backdrop-filter: none; -webkit-backdrop-filter: none; }
}
@media (prefers-contrast: more) {
  .studio-surface { border-color: #636368; }
}
</style>
