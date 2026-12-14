export function apiOrigin(value: string): string {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.origin !== value.replace(/\/$/, '')) {
    throw new Error('Expected the HTTPS origin of the transcription service without a path.')
  }
  return url.origin
}
