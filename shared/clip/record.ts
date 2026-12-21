import { captureTab, matchesTab } from './capture'
import { encodeClip } from './pcm'
import { clipName, type ClipRange } from './selection'
import type { ClipPlayer } from './player'

interface RecordingOptions {
  signal: AbortSignal
  progress: (elapsed: number) => void
}

interface Batch {
  frame: number
  channels: Float32Array[]
}

/** A single tab grant covers one play-through. Never request it during preview. */
export async function recordClip(player: ClipPlayer, range: ClipRange, options: RecordingOptions): Promise<File> {
  if (!player.valid || !player.normalSpeed) throw new Error('source')
  const session = new AbortController()
  const { signal } = session
  const interrupt = () => session.abort(new Error('interrupted'))
  const visibility = () => { if (document.hidden) interrupt() }
  options.signal.throwIfAborted()
  options.signal.addEventListener('abort', interrupt, { once: true })
  document.addEventListener('visibilitychange', visibility, { signal })
  window.addEventListener('pagehide', interrupt, { signal })
  let context: AudioContext | undefined
  let node: AudioWorkletNode | undefined
  try {
    const { stream, handle } = await captureTab(signal)
    signal.throwIfAborted()
    if (document.hidden) throw new Error('interrupted')
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', interrupt, { signal })
      track.addEventListener('capturehandlechange', interrupt, { signal })
    }
    const timeout = setTimeout(interrupt, (range.end - range.start + 18) * 1000)
    signal.addEventListener('abort', () => {
      clearTimeout(timeout)
      node?.port.close()
      node?.disconnect()
      void context?.close()
      player.pause()
    }, { once: true })
    context = new AudioContext({ sampleRate: 48000 })
    const processorUrl = new URL('../../assets/clip-processor.js', import.meta.url)
    await Promise.all([context.resume(), context.audioWorklet.addModule(processorUrl)])
    signal.throwIfAborted()
    // A tab can initially report mono silence and then switch to stereo on playback.
    node = new AudioWorkletNode(context, 'clip-processor', { channelCountMode: 'explicit', channelCount: 2 })
    node.onprocessorerror = interrupt
    context.createMediaStreamSource(stream).connect(node).connect(context.destination)
    player.prepareRecording(signal)
    const bytes = await collect(context, node, player, range, options.progress, signal, () => matchesTab(stream, handle))
    signal.throwIfAborted()
    return new File([bytes], clipName(player.title, range), { type: 'audio/wav' })
  } finally {
    options.signal.removeEventListener('abort', interrupt)
    session.abort()
  }
}

/** Use the audio clock, not wall-clock time or the first audible note, to preserve rests. */
function collect(context: AudioContext, node: AudioWorkletNode, player: ClipPlayer, range: ClipRange,
  progress: (elapsed: number) => void, signal: AbortSignal, sameTab: () => boolean): Promise<Uint8Array<ArrayBuffer>> {
  const rate = context.sampleRate
  const seconds = range.end - range.start
  const frames = Math.round(seconds * rate)
  const capacity = frames + 15 * rate
  return new Promise((resolve, reject) => {
    let first = -1
    let written = 0
    let playStart: number | undefined
    let offset: number | undefined
    let samples: Float32Array[] = []
    let stopping = false
    const fail = () => reject(new Error('interrupted'))
    const outOfSync = () => reject(new Error('sync'))
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })

    node.port.onmessage = ({ data }: MessageEvent<Batch>) => {
      if (signal.aborted || !data?.channels.length) return fail()
      const { frame, channels } = data
      if (first < 0) {
        first = frame
        samples = channels.map(() => new Float32Array(capacity))
        if (!sameTab() || !player.valid || document.hidden) return fail()
        void player.play(range).catch(fail)
      }
      const size = channels[0]!.length
      if (frame !== first + written || written + size > capacity || channels.length !== samples.length) return fail()
      channels.forEach((chunk, i) => samples[i]!.set(chunk, written))
      written += size
      if (stopping && offset !== undefined && written >= offset + frames) {
        try {
          resolve(encodeClip(samples, rate, offset, frames))
        } catch (error) { reject(error) }
      }
    }

    const watch = setInterval(() => {
      if (first < 0 || stopping) return
      if (!sameTab() || document.hidden) return fail()
      const state = player.state
      // loadVideoById briefly clears the URL and playback rate while seeking.
      if (playStart === undefined && state !== 'playing') return
      if (!player.valid || !player.normalSpeed) return fail()
      const elapsed = player.position - range.start
      if (playStart === undefined) {
        if (!Number.isFinite(elapsed) || Math.abs(elapsed) > .4) return outOfSync()
        playStart = context.currentTime - elapsed
      }
      if (!Number.isFinite(elapsed) || Math.abs(context.currentTime - playStart - elapsed) > .35) return outOfSync()
      const atEnd = (state === 'ended' || state === 'paused') && elapsed >= seconds - .05
      if (state !== 'playing' && !atEnd) return fail()
      // Wait for the player clock to advance. Tab audio is captured before the
      // output device, so speaker/headphone latency must not shift the selection.
      if (offset === undefined && elapsed >= .2) {
        playStart = context.currentTime - elapsed
        offset = Math.round(playStart * rate) - first
        if (offset < 0) return fail()
      }
      progress(Math.max(0, Math.min(seconds, elapsed)))
      if (elapsed >= seconds || atEnd) {
        stopping = true
        player.pause()
      }
    }, 20)
    signal.addEventListener('abort', () => clearInterval(watch), { once: true })
  })
}
