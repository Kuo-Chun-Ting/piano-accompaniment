<template>
  <main class="app-shell">
    <StudioToolbar />
    <div class="workspace">
      <AudioScoreWorkspace />
    </div>
  </main>
</template>

<style scoped>
:global(html),
:global(body) {
  margin: 0;
  background: var(--bg);
}
.app-shell {
  min-height: 100vh;
  background: var(--bg);
  color: var(--label);
  font-family: var(--font);
  -webkit-font-smoothing: antialiased;
}
.app-shell,
.app-shell :deep(*) {
  box-sizing: border-box;
}
.app-shell > :deep(.studio-toolbar) { position: sticky; top: 0; z-index: 20; }
.workspace {
  display: grid;
  width: calc(100% - 48px);
  gap: 18px;
  margin: 18px auto 0;
}
@media (max-width: 720px) {
  .workspace {
    width: calc(100% - 24px);
  }
}
</style>
