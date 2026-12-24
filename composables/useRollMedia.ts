/** Follows a media query. False until the page is in the browser. */
export function useRollMedia(query: string): Ref<boolean> {
  const matches = ref(false)
  let media: MediaQueryList | undefined
  const update = (): void => { matches.value = Boolean(media?.matches) }
  onMounted(() => {
    media = window.matchMedia(query)
    media.addEventListener('change', update)
    update()
  })
  onBeforeUnmount(() => media?.removeEventListener('change', update))
  return matches
}
