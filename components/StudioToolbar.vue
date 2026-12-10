<script setup lang="ts">
import ProductIcon from './ProductIcon.vue'
import AppearanceToggle from './AppearanceToggle.vue'
</script>

<template>
  <header class="studio-toolbar glass">
    <div class="brand">
      <ProductIcon class="app-icon" />
      <h1>Piano Accompaniment Studio</h1>
    </div>
    <AppearanceToggle />
  </header>
</template>

<style scoped>
.studio-toolbar {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 24px;
  border-radius: 0;
  box-shadow: inset 0 -1px 0 var(--separator);
}
.brand { display: flex; align-items: center; gap: 10px; }
.app-icon {
  display: block;
  width: 20px;
  height: 24px;
  flex-shrink: 0;
  color: var(--label);
}
h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -.01em;
}
@media (max-width: 780px) {
  .studio-toolbar { padding: 8px 16px; }
}
</style>
