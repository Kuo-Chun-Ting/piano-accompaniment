export function useAudioScoreApiUrl(): (path: string) => string {
  const { apiOrigin } = useRuntimeConfig().public
  return path => path.startsWith('/api/') ? apiOrigin + path : path
}
