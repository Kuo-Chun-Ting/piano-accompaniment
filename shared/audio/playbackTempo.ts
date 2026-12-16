export const MIN_PLAYBACK_BPM = 40
export const MAX_PLAYBACK_BPM = 200

export function normalizePlaybackBpm(value: number): number {
  return Math.min(MAX_PLAYBACK_BPM, Math.max(MIN_PLAYBACK_BPM, Math.round(value)))
}
