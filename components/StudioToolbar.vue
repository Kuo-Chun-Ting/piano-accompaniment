<script setup lang="ts">
import ProductIcon from './ProductIcon.vue'
</script>

<template>
  <header class="studio-toolbar">
    <div class="brand">
      <ProductIcon class="app-icon" />
      <h1>Piano Accompaniment Studio</h1>
    </div>
  </header>
</template>

<style scoped>
.studio-toolbar {
  display: flex;
  min-height: 58px;
  align-items: center;
  padding: 8px 24px;
  background: transparent;
}
.brand { display: flex; align-items: center; gap: 10px; }
.app-icon {
  display: block;
  width: 24px;
  height: 28px;
  flex-shrink: 0;
  color: #1d1d1f;
}
h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -.01em;
}
@media (max-width: 780px) {
  .studio-toolbar { padding: 10px 16px; }
}
@media (max-width: 560px) {
  .brand h1 { font-size: 13px; }
}
</style>
