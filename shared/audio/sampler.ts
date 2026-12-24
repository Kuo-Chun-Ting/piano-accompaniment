import { pitchToMidi, sharpNames, spellPitch } from '~/shared/arrangement/pitch'
import { normalizeSamplePitch, PIANO_SAMPLE_URLS } from '~/shared/audio/pianoSamples'
import { getPlaybackGain } from '~/shared/audio/playbackVelocity'
import type { PlaybackEvent, PlaybackSchedule } from './playbackSchedule'

const RELEASE_SECONDS = 0.12

export function createSampler(output: (context: AudioContext) => AudioNode) {
  const activeSources = new Set<AudioBufferSourceNode>()
  const sampleBuffers = new Map<string, AudioBuffer>()
  const loadingSamples = new Map<string, Promise<void>>()
  let previewRequest = 0

  async function load(context: AudioContext): Promise<void> {
    await Promise.all(Object.keys(PIANO_SAMPLE_URLS).map(key => loadSample(context, key)))
  }

  function play(context: AudioContext, plan: PlaybackSchedule, start: number, offset: number): void {
    for (const event of plan.events) {
      if (event.startSeconds + event.durationSeconds > offset) scheduleEvent(context, event, start, offset)
    }
  }

  function stop(): void {
    previewRequest++
    stopActiveSources()
  }

  async function prepareAudition(): Promise<void> {
    if (typeof OfflineAudioContext === 'undefined') return
    const decoder = new OfflineAudioContext(1, 1, 44100)
    const keys = Object.keys(PIANO_SAMPLE_URLS).filter(key => pitchToMidi(key) % 6 === 0)
    await Promise.allSettled(keys.map(key => loadSample(decoder, key)))
  }

  async function preview(pitch: string, getContext: () => Promise<AudioContext>): Promise<void> {
    const request = ++previewRequest
    const audioContext = await getContext()
    if (request !== previewRequest) return
    const actual = sampleKey(pitch)
    const nearest = spellPitch(Math.max(24, Math.round(pitchToMidi(pitch) / 6) * 6), sharpNames)
    const source = !sampleBuffers.has(actual) && sampleBuffers.has(nearest) ? nearest : actual
    if (!sampleBuffers.has(source)) await loadSample(audioContext, source)
    if (request !== previewRequest) return
    stopActiveSources()
    schedulePitch(audioContext, sampleBuffers, pitch, audioContext.currentTime, 0.7, undefined, 0, source)
  }

  function loadSample(audioContext: BaseAudioContext, key: string): Promise<void> | undefined {
    if (sampleBuffers.has(key)) return
    const pending = loadingSamples.get(key)
    if (pending) return pending
    const request = fetch(PIANO_SAMPLE_URLS[key]!)
      .then(async response => {
        if (!response.ok) throw new Error(`Piano sample failed to load: ${key}`)
        sampleBuffers.set(key, await audioContext.decodeAudioData(await response.arrayBuffer()))
      })
      .finally(() => loadingSamples.delete(key))
    loadingSamples.set(key, request)
    return request
  }

  function stopActiveSources(): void {
    activeSources.forEach((source) => {
      try {
        source.stop()
      } catch {
        // A source may already have ended naturally.
      }
    })
    activeSources.clear()
  }

  function scheduleEvent(
    audioContext: AudioContext,
    event: PlaybackEvent,
    playbackStartedAt: number,
    playbackOffsetSeconds: number,
  ): void {
    const relativeStart = Math.max(0, event.startSeconds - playbackOffsetSeconds)
    const skippedDuration = Math.max(0, playbackOffsetSeconds - event.startSeconds)
    const remainingDuration = event.durationSeconds - skippedDuration

    event.pitches.forEach((pitch) => {
      schedulePitch(
        audioContext,
        sampleBuffers,
        pitch,
        playbackStartedAt + relativeStart,
        remainingDuration,
        event.velocity,
        skippedDuration,
      )
    })
  }

  function schedulePitch(
    audioContext: AudioContext,
    buffers: Map<string, AudioBuffer>,
    pitch: string,
    startSeconds: number,
    durationSeconds: number,
    velocity: number | undefined,
    offsetSeconds = 0,
    key = sampleKey(pitch),
  ): void {
    const buffer = buffers.get(key)
    if (!buffer) {
      throw new Error(`Unsupported piano sample: ${pitch}`)
    }

    const source = audioContext.createBufferSource()
    const gain = audioContext.createGain()
    const releaseStart = startSeconds + Math.max(0, durationSeconds - RELEASE_SECONDS)

    source.buffer = buffer
    if (key !== normalizeSamplePitch(pitch)) source.playbackRate.value = 2 ** ((pitchToMidi(pitch) - pitchToMidi(key)) / 12)
    const playbackGain = getPlaybackGain(velocity)
    gain.gain.setValueAtTime(playbackGain, startSeconds)
    gain.gain.setValueAtTime(playbackGain, releaseStart)
    gain.gain.linearRampToValueAtTime(0, startSeconds + durationSeconds)
    source.connect(gain).connect(output(audioContext))
    source.addEventListener('ended', () => activeSources.delete(source), { once: true })
    if (offsetSeconds) source.start(startSeconds, offsetSeconds * source.playbackRate.value)
    else source.start(startSeconds)
    source.stop(startSeconds + durationSeconds + 0.02)
    activeSources.add(source)
  }

  return { load, play, preview, prepareAudition, stop }
}

// The sample bank starts at C1. Play the next octave at half speed for the three lowest keys.
function sampleKey(pitch: string): string {
  return normalizeSamplePitch(pitch).replace(/0$/, '1')
}
