import type { ClipPlayer } from '~/shared/clip/player'
import type { ClipRange } from '~/shared/clip/selection'

const PAUSE_RETRY_MS = 1000
const PLAYBACK_TIMEOUT_MS = 10000
const PAUSE_ALIGNMENT_SECONDS = 0.1
const NATIVE_PLAY_TOLERANCE_SECONDS = 0.5
const SEEK_EARLY_SECONDS = 0.5
const SEEK_LATE_SECONDS = 1

function frameTime(player: ClipPlayer, seconds: number): number {
  // A cue can round up by almost a second. Seeking to the duration itself shows the end screen.
  const duration = player.duration
  // A video that has ended plays for a moment when it is loaded again, and must not end once more.
  const margin = player.state === 'waiting' || player.state === 'ended' ? 1 : PAUSE_ALIGNMENT_SECONDS
  return Math.min(seconds, Math.floor(duration), Math.max(0, duration - margin))
}

export function useClipPreview(player: Ref<ClipPlayer | undefined>, range: Ref<ClipRange>, error: Ref<string>) {
  const position = ref(0)
  const previewing = ref(false)
  let pending: 'play' | 'resume' | 'pause' | undefined
  let lastUpdate = 0
  const frame = shallowRef<{ target: number; sent?: number; retried?: boolean; held: boolean; restoreSound: boolean }>()
  const framePending = computed(() => !!frame.value)

  function resetPreview(): void {
    pending = undefined
    frame.value = undefined
    previewing.value = false
    position.value = 0
  }

  function pause(): void {
    previewing.value = false
    pending = 'pause'
    lastUpdate = performance.now()
    player.value?.pause()
  }

  function scrub(seconds: number): void {
    const current = player.value
    if (!current) return
    if (frame.value) {
      frame.value.target = seconds
      frame.value.held = true
      return
    }
    // A seek before first play starts YouTube. Mute without changing the volume.
    frame.value = { target: seconds, held: true, restoreSound: !current.muted }
    if (!current.muted) current.muted = true
    if (previewing.value || current.state === 'playing' || current.state === 'buffering') current.pause()
    pending = undefined
    previewing.value = false
    lastUpdate = performance.now()
  }

  function finishScrub(next?: ClipRange, resume = false): void {
    const request = frame.value
    if (!request) return
    request.held = false
    lastUpdate = performance.now()
    if (next) {
      range.value = next
      position.value = request.target
    } else if (resume) {
      return seek(position.value, true)
    } else {
      request.target = position.value
    }
    updatePreview()
  }

  /** YouTube covers a video that has ended with its suggestions. */
  function restoreFrame(): void {
    scrub(position.value)
    finishScrub()
  }

  function releaseFrame(current: ClipPlayer): void {
    if (frame.value?.restoreSound) current.muted = false
    frame.value = undefined
  }

  function updateFrame(current: ClipPlayer, event?: ClipPlayer['state']): void {
    const request = frame.value
    if (!request) return
    const elapsed = performance.now() - lastUpdate
    if (event === 'playing' || (current.state === 'playing' && elapsed > PAUSE_RETRY_MS)) {
      current.pause()
      lastUpdate = performance.now()
      return
    }
    if (elapsed > PLAYBACK_TIMEOUT_MS && !request.held) {
      if (current.state === 'paused' || request.sent === undefined) releaseFrame(current)
      else current.pause()
      lastUpdate = performance.now()
      error.value = 'unavailable'
      return
    }
    if (!current.muted || !current.duration || current.state === 'playing' || current.state === 'buffering') return
    const target = frameTime(current, request.target)
    const arrived = Math.abs(current.position - target) <= NATIVE_PLAY_TOLERANCE_SECONDS
    // A cancelled recording can leave YouTube ended. A gap in buffered data can also stall a paused seek.
    const stalled = current.state === 'paused' && request.sent === target && !arrived && elapsed > PAUSE_RETRY_MS
    if (current.state === 'ended' || stalled) {
      if (request.retried) return
      request.retried = true
      request.sent = target
      lastUpdate = performance.now()
      current.reloadFrame(target)
      return
    }
    if (request.sent !== undefined && current.state !== 'paused') return
    // YouTube can skip intermediate positions and finish a paused seek without another state event.
    if (request.sent !== target) {
      request.sent = target
      request.retried = false
      lastUpdate = performance.now()
      current.seek(target)
    } else if (arrived && !request.held) releaseFrame(current)
  }

  function seek(seconds: number, resume = previewing.value): void {
    const current = player.value
    if (!current) return
    const { start, end } = range.value
    position.value = Math.max(start, Math.min(end, seconds))
    if (!resume || (end && position.value === end)) {
      if (frame.value) {
        frame.value.target = position.value
        return
      }
      // While an earlier seek loads, the new position waits until the player has paused.
      if (previewing.value || current.state === 'playing' || current.state === 'buffering') pause()
      // Seeking an unstarted or cued iframe would start playback without a click.
      else if (current.state === 'paused') current.seek(position.value)
      return
    }
    releaseFrame(current)
    error.value = ''
    // A rapid release can request playback before the previous pause is acknowledged.
    pending = pending === 'pause' ? 'resume' : 'play'
    previewing.value = true
    lastUpdate = performance.now()
    try {
      current.preview(end ? position.value : undefined)
    } catch {
      pause()
      error.value = 'unavailable'
    }
  }

  function listen(): void {
    if (previewing.value) return pause()
    seek(position.value >= range.value.end ? range.value.start : position.value, true)
  }

  function change(next: ClipRange): void {
    range.value = next
    if (position.value < next.start || position.value >= next.end) seek(position.value)
  }

  function updatePreview(event?: ClipPlayer['state']): void {
    const current = player.value
    if (!current) return
    if (frame.value) return updateFrame(current, event)
    const now = performance.now()
    if (waitingForPause(current, now, event)) return
    if (event === 'paused' && pending === 'play' && Math.abs(current.position - position.value) < SEEK_LATE_SECONDS) {
      pending = undefined
      previewing.value = false
      return
    }
    if (!previewing.value && !acceptNativePlay(current, now)) return
    if (waitingForPlayback(current, now)) return
    lastUpdate = now
    followPlayer(current)
  }

  function waitingForPause(current: ClipPlayer, now: number, event?: ClipPlayer['state']): boolean {
    if (pending !== 'pause') return false
    if (current.state === 'playing' || current.state === 'buffering') {
      // YouTube can miss a pause that arrives before the video has started.
      if (event === 'playing' || now - lastUpdate > PAUSE_RETRY_MS) pause()
      return true
    }
    pending = undefined
    if (current.state === 'ended' && range.value.end) {
      restoreFrame()
      return true
    }
    if (current.state === 'paused' && range.value.end &&
        Math.abs(current.position - position.value) > PAUSE_ALIGNMENT_SECONDS) {
      current.seek(position.value)
    }
    return false
  }

  function acceptNativePlay(current: ClipPlayer, now: number): boolean {
    if (current.state !== 'playing') return false
    const { start, end } = range.value
    const target = end && position.value >= end ? start : position.value
    if (end && (current.position < start || Math.abs(current.position - target) > NATIVE_PLAY_TOLERANCE_SECONDS)) {
      seek(target, true)
      return false
    }
    previewing.value = true
    lastUpdate = now
    error.value = ''
    return true
  }

  function waitingForPlayback(current: ClipPlayer, now: number): boolean {
    const { state, position: elapsed } = current
    if (!pending && state !== 'buffering' && state !== 'waiting' && range.value.end) return false
    if (now - lastUpdate > PLAYBACK_TIMEOUT_MS) {
      pause()
      error.value = 'unavailable'
      return true
    }
    if (!range.value.end || state !== 'playing' || !Number.isFinite(elapsed)) return true
    // Ignore callbacks for the old position while a new seek is in flight.
    if (pending && (elapsed < position.value - SEEK_EARLY_SECONDS || elapsed > position.value + SEEK_LATE_SECONDS)) return true
    pending = undefined
    return false
  }

  function followPlayer(current: ClipPlayer): void {
    const { start, end } = range.value
    const { state, position: elapsed } = current
    if (state === 'ended' || elapsed >= end) {
      position.value = end
      pause()
    } else if (Number.isFinite(elapsed)) {
      position.value = Math.max(start, elapsed)
      if (state === 'paused') previewing.value = false
      else if (elapsed < start - SEEK_EARLY_SECONDS) seek(start, true)
    }
  }

  return { position, previewing, pause, scrub, finishScrub, framePending, listen, seek, change, updatePreview, resetPreview }
}
