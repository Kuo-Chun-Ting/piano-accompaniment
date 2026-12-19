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
    <div class="preferences">
      <LanguageSelect />
      <AppearanceToggle />
    </div>
  </header>
</template>

<style scoped>
.studio-toolbar {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 24px;
  border-radius: 0;
  box-shadow: inset 0 -1px 0 var(--separator);
}
.preferences { display: flex; align-items: center; gap: 4px; }
.preferences :deep(.preference-button) {
  display: inline-flex;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--label-2);
  cursor: pointer;
}
.preferences :deep(.preference-button:hover),
.preferences :deep(.preference-button[aria-expanded="true"]) { background: var(--fill); }
.preferences :deep(.preference-button:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.preferences :deep(.preference-button svg) {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media (pointer: coarse), (max-width: 720px) {
  .preferences :deep(.preference-button) { width: 44px; height: 44px; }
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
@media (max-width: 400px) {
  .studio-toolbar { padding: 4px 12px; gap: 4px; }
  .preferences { gap: 0; }
  .brand { gap: 6px; }
  h1 { font-size: 14px; }
}
@media (max-width: 350px) {
  .studio-toolbar { padding-inline: 8px; }
  h1 { font-size: 13px; letter-spacing: -.025em; }
}
</style>
