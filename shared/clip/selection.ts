import { MAX_AUDIO_SECONDS } from '../audio-transcription/job'
import { formatElapsedTime } from '../ui/elapsedTime'

export type ClipRange = { start: number; end: number }
export type ClipSelection = { videoId: string; range: ClipRange; volume: number }

export function parseVideo(input: string): string | undefined {
  let url: URL
  try { url = new URL(input) } catch { return }
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) return
  const { hostname, pathname, searchParams } = url
  if (hostname === 'youtu.be') return /^\/([\w-]{11})\/?$/.exec(pathname)?.[1]
  if (!['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(hostname)) return
  if (pathname === '/watch') {
    const id = searchParams.get('v')
    return id && /^[\w-]{11}$/.test(id) ? id : undefined
  }
  return /^\/(?:shorts|embed)\/([\w-]{11})\/?$/.exec(pathname)?.[1]
}

export function clipAt(position: number, duration: number, length = MAX_AUDIO_SECONDS): ClipRange {
  const end = Math.min(duration, length, MAX_AUDIO_SECONDS)
  return moveClip({ start: 0, end }, Math.floor(position), duration)
}

export function resizeClip(range: ClipRange, side: keyof ClipRange, seconds: number, duration: number): ClipRange {
  const value = Math.round(seconds)
  const { start, end } = range
  if (side === 'start') return { start: Math.max(0, end - MAX_AUDIO_SECONDS, Math.min(value, end - 1)), end }
  return { start, end: Math.min(duration, start + MAX_AUDIO_SECONDS, Math.max(value, start + 1)) }
}

export function moveClip(range: ClipRange, offset: number, duration: number): ClipRange {
  const delta = Math.max(-range.start, Math.min(duration - range.end, Math.round(offset)))
  return { start: range.start + delta, end: range.end + delta }
}

export function clipName(title: string, range: ClipRange): string {
  const code = (seconds: number) => formatElapsedTime(seconds).replace(':', '')
  const suffix = ` ${code(range.start)}–${code(range.end)}.wav`
  const safe = title.replace(/[\\/\x00-\x1f:*?"<>|]/g, ' ').trim() || 'Clip'
  return safe.slice(0, 120 - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + suffix
}

export function horizontalStep(event: KeyboardEvent): number {
  if (event.metaKey || event.ctrlKey || event.altKey) return 0
  const seconds = event.shiftKey ? 1 : 5
  if (event.key === 'ArrowLeft') return -seconds
  return event.key === 'ArrowRight' ? seconds : 0
}
