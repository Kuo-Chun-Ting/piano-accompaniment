import { computed, ref, watch } from 'vue'

/** A drag previews the destination without moving the music until release. */
export function usePlaybackSeek(progress: () => number, status: () => string | undefined, commit: (value: number) => void) {
  const draftProgress = ref<number | null>(null)
  const shownProgress = computed(() => draftProgress.value ?? progress())
  watch(status, value => { if (value === 'idle') draftProgress.value = null })

  function previewSeek(event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber
    if (Number.isFinite(value)) draftProgress.value = Math.min(1, Math.max(0, value))
  }

  function seek(event: Event): void {
    const progress = (event.target as HTMLInputElement).valueAsNumber
    if (Number.isFinite(progress)) commit(Math.min(1, Math.max(0, progress)))
    draftProgress.value = null
  }

  let origin: number | undefined
  function cancel(): void {
    draftProgress.value = null
    origin = undefined
  }
  const seekEvents = {
    pointerdown(event: Event) { origin = (event.target as HTMLInputElement).valueAsNumber },
    pointerup() {
      // A range that ends where it began can omit the native change event.
      if (draftProgress.value === origin) cancel()
      origin = undefined
    },
    input: previewSeek, change: seek, pointercancel: cancel, blur: cancel,
  }
  return { draftProgress, shownProgress, seekEvents }
}
