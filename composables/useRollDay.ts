/** True in the light appearance. It follows the choice made on the page, or the system when there is none. */
export function useRollDay(): Readonly<Ref<boolean>> {
  const day = ref(true)
  const dark = import.meta.client ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined
  let chosen: MutationObserver | undefined

  function read(): void {
    const theme = document.documentElement.dataset.theme
    day.value = theme ? theme === 'light' : !dark?.matches
  }
  onMounted(() => {
    read()
    dark?.addEventListener('change', read)
    chosen = new MutationObserver(read)
    chosen.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  })
  onBeforeUnmount(() => {
    dark?.removeEventListener('change', read)
    chosen?.disconnect()
  })
  return day
}
