import type { ClipRange } from './selection'
import { parseVideo } from './selection'

export interface ClipPlayer {
  readonly duration: number
  readonly position: number
  readonly state: 'playing' | 'paused' | 'buffering' | 'ended' | 'waiting'
  readonly title: string
  readonly normalSpeed: boolean
  readonly valid: boolean
  muted: boolean
  volume: number
  preview: (position?: number) => void
  seek: (position: number) => void
  reloadFrame: (position: number) => void
  prepareRecording: (signal: AbortSignal) => void
  play: (range: ClipRange) => Promise<void>
  pause: () => void
  destroy: () => void
}

interface YouTubePlayer {
  getVolume(): number
  setVolume(value: number): void
  mute(): void
  unMute(): void
  isMuted(): boolean
  getDuration(): number
  getCurrentTime(): number
  getPlaybackRate(): number
  getPlayerState(): number
  getVideoUrl(): string
  getVideoData?(): { title?: string; isLive?: boolean }
  loadVideoById(options: { videoId: string; startSeconds: number; endSeconds?: number }): void
  playVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  pauseVideo(): void
  destroy(): void
}
interface YouTubeAPI {
  Player: new (node: HTMLElement, options: {
    videoId: string
    width: string
    height: string
    playerVars: { origin: string; playsinline: number; controls: number; disablekb: number }
    events: { onStateChange: (event: { data: number }) => void; onReady: () => void; onError: () => void; onAutoplayBlocked: () => void }
  }) => YouTubePlayer
}

const youtube = () => window as Window & { YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void }
let loading: Promise<YouTubeAPI> | undefined

function loadAPI(): Promise<YouTubeAPI> {
  const host = youtube()
  if (host.YT?.Player) return Promise.resolve(host.YT)
  if (loading) return loading
  loading = new Promise<YouTubeAPI>((resolve, reject) => {
    const script = document.createElement('script')
    const timer = setTimeout(fail, 15000)
    function fail(): void {
      clearTimeout(timer)
      script.remove()
      loading = undefined
      delete host.onYouTubeIframeAPIReady
      reject(new Error('unavailable'))
    }
    host.onYouTubeIframeAPIReady = () => {
      if (!host.YT?.Player) return fail()
      clearTimeout(timer)
      delete host.onYouTubeIframeAPIReady
      resolve(host.YT)
    }
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = fail
    document.head.append(script)
  })
  return loading
}

function playerState(code: number): ClipPlayer['state'] {
  switch (code) {
    case 0: return 'ended'
    case 1: return 'playing'
    case 2: return 'paused'
    case 3: return 'buffering'
    default: return 'waiting'
  }
}

function youtubePlayer(player: YouTubePlayer, id: string): ClipPlayer {
  return {
    get duration() { return player.getDuration() },
    get position() { return player.getCurrentTime() },
    get normalSpeed() { return player.getPlaybackRate() === 1 },
    get muted() { return player.isMuted() },
    set muted(value: boolean) {
      if (value) player.mute()
      else player.unMute()
    },
    get volume() { return player.isMuted() ? 0 : Math.round(player.getVolume()) },
    set volume(value: number) {
      player.setVolume(value)
      if (value > 0 && player.isMuted()) player.unMute()
    },
    get title() { return player.getVideoData?.().title || id },
    get valid() {
      return parseVideo(player.getVideoUrl()) === id && !player.getVideoData?.().isLive
    },
    get state() { return playerState(player.getPlayerState()) },
    // During preview the user can still move the endpoint. Only recording fixes both limits.
    preview(position) {
      if (position !== undefined) player.seekTo(position, true)
      player.playVideo()
    },
    seek: position => player.seekTo(position, true),
    reloadFrame: position => player.loadVideoById({ videoId: id, startSeconds: position }),
    prepareRecording(signal) {
      const volume = player.getVolume()
      const muted = player.isMuted()
      signal.addEventListener('abort', () => {
        if (muted) player.mute()
        player.setVolume(volume)
      }, { once: true })
      player.setVolume(100)
      if (muted) player.unMute()
    },
    async play({ start, end }) {
      player.loadVideoById({ videoId: id, startSeconds: start, endSeconds: end })
    },
    pause: () => player.pauseVideo(),
    destroy: () => player.destroy(),
  }
}

export async function createPlayer(host: HTMLElement, videoId: string, signal: AbortSignal, failed: () => void,
  stateChanged: (state: ClipPlayer['state']) => void): Promise<ClipPlayer> {
  const api = await loadAPI()
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const frame = document.createElement('div')
    host.replaceChildren(frame)
    let ready = false
    const timer = setTimeout(unavailable, 15000)
    function abort(): void {
      clearTimeout(timer)
      player.destroy()
      reject(signal.reason)
    }
    function unavailable(): void {
      if (signal.aborted) return
      if (ready) return failed()
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      player.destroy()
      reject(new Error('unavailable'))
    }
    const player = new api.Player(frame, {
      width: '100%', height: '100%', videoId,
      playerVars: { origin: location.origin, playsinline: 1, controls: 0, disablekb: 1 },
      events: {
        onReady() {
          clearTimeout(timer)
          signal.removeEventListener('abort', abort)
          ready = true
          resolve(youtubePlayer(player, videoId))
        },
        onStateChange(event) {
          if (ready && !signal.aborted) stateChanged(playerState(event.data))
        },
        onError: unavailable,
        onAutoplayBlocked: unavailable,
      },
    })
    signal.addEventListener('abort', abort, { once: true })
  })
}
