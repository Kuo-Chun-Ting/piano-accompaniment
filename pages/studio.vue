<script setup lang="ts">
import '~/assets/roll/roll.css'
import { trackStudioKeyboard } from '~/shared/salon/studioKeyboard'

// A prerendered route briefly has no query until Nuxt restores the visited address.
const ready = ref(false)
onNuxtReady(() => { ready.value = true })

let stopTracking: (() => void) | undefined
onMounted(() => { stopTracking = trackStudioKeyboard() })
onBeforeUnmount(() => stopTracking?.())
</script>
<template>
  <ClientOnly v-if="ready">
    <RollStudio />
  </ClientOnly>
  <main v-else class="studio-loading" aria-busy="true" />
</template>
<style scoped>
.studio-loading {
  position: fixed;
  inset: 0;
  background: radial-gradient(ellipse at 62% 30%, #574b3d, #211c18 65%, #130f0e);
}
</style>

<style>
.roll-body[data-studio-typing] .dim:focus-within {
  top: var(--studio-top);
  bottom: auto;
  height: var(--studio-height);
  box-sizing: border-box;
}
.roll-body[data-studio-typing] .room-prefs:focus-within {
  top: calc(var(--studio-top) + 5px);
  max-height: calc(var(--studio-height) - 10px);
}
.roll-body[data-studio-typing] .editor:focus-within {
  top: auto !important;
  bottom: calc(100% - var(--studio-top) - var(--studio-height) + 4px) !important;
  max-height: calc(var(--studio-height) - 8px);
}
.roll-body[data-studio-typing] .shelf-place:focus-within {
  padding-block: 4px;
}
.roll-body[data-studio-typing] .roll-shelf:focus-within {
  overflow-y: auto;
}
.roll-body[data-studio-typing] .roll-shelf:focus-within .scroll {
  flex-shrink: 0;
  min-height: 110px;
}
.roll-body[data-studio-typing] .roll-intake input[data-test=link] {
  min-height: clamp(36px, calc(var(--studio-height) - 12px), 64px);
}
/* A short score stage clips a dropdown below the toolbar. Open it on the toolbar. */
@media (max-height: 620px) {
  .roll-studio .desk .score-controls .key-control { position: static; }
  .roll-studio .desk .score-controls .key-panel {
    box-sizing: border-box;
    inset: 4px auto auto 4px;
    max-width: calc(100% - 8px);
    max-height: min(300px, 54dvh);
    overscroll-behavior: contain;
  }
}
@media (pointer: coarse) {
  .roll-body .roll-studio input:is([type=text], [type=url], [type=search], [data-time], :not([type])),
  .roll-body .editor input:not([type=range]) { font-size: max(16px, 1em); }
}
</style>
