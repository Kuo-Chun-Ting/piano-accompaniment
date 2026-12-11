export function readScoreIdFromUrl(): string | null {
  return new URL(window.location.href).searchParams.get('score')
}

export function writeScoreIdToUrl(id?: string): void {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set('score', id)
  else url.searchParams.delete('score')
  window.history.replaceState(window.history.state, '', url)
}
