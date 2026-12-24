export type PlaybackStatus = 'idle' | 'loading' | 'paused' | 'playing'

/** A play request stays active while its sound loads. Only playing advances the beat. */
export function isPlayingOrLoading(status: PlaybackStatus | undefined): boolean {
  return status === 'playing' || status === 'loading'
}
