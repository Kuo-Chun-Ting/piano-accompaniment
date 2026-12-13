import { toValue, type MaybeRefOrGetter } from 'vue'
import type { ScoreVersion } from '~/shared/arrangement/types'
import {
  buildPlaybackPosition,
  buildPlaybackSchedule,
  retimePlaybackSeconds,
  type PlaybackEvent,
  type PlaybackPosition,
  type PlaybackSchedule,
} from '~/shared/audio/playbackSchedule'
import { normalizeSamplePitch, PIANO_SAMPLE_URLS } from '~/shared/audio/pianoSamples'
import { getPlaybackGain } from '~/shared/audio/playbackVelocity'
import {
  getReferenceAudioBeatOffset,
  getReferenceAudioPlaybackRate,
  getReferenceAudioSeconds,
  type ReferenceAudio,
} from '~/shared/audio/referenceAudio'

type PlaybackStatus = 'idle' | 'loading' | 'paused' | 'playing'
export type PlaybackMode = 'score' | 'reference'

const PLAYBACK_DELAY_SECONDS = 0.05
const RELEASE_SECONDS = 0.12

const EMPTY_POSITION: PlaybackPosition = {
  elapsedSeconds: 0,
  totalDurationSeconds: 0,
  progress: 0,
  measureIndex: 0,
  measureProgress: 0,
  beat: 1,
  activeEventIds: [],
}

export function usePianoPlayback(
  referenceAudio: MaybeRefOrGetter<ReferenceAudio | undefined> = undefined,
) {
  const status = ref<PlaybackStatus>('idle')
  const mode = ref<PlaybackMode>('score')
  const errorMessage = ref<string | null>(null)
  const position = ref<PlaybackPosition>({ ...EMPTY_POSITION })
  const activeSources = new Set<AudioBufferSourceNode>()
  let context: AudioContext | null = null
  let referencePlayer: HTMLAudioElement | null = null
  const sampleBuffers = new Map<string, AudioBuffer>()
  const loadingSamples = new Map<string, Promise<void>>()
  let schedule: PlaybackSchedule | null = null
  let completionTimer: ReturnType<typeof setTimeout> | null = null
  let animationFrame: number | null = null
  let playbackStartedAt = 0
  let playbackOffsetSeconds = 0
  let requestId = 0

  let previewRequest = 0
  async function previewPitch(pitch: string): Promise<void> {
    if (status.value === 'playing' || status.value === 'loading') return
    const request = ++previewRequest
    try {
      const audioContext = await getAudioContext()
      await loadSample(audioContext, sampleKey(pitch))
      if (request !== previewRequest) return
      errorMessage.value = null
      stopActiveSources()
      schedulePitch(audioContext, sampleBuffers, pitch, audioContext.currentTime, 0.7, undefined)
    } catch {
      if (request === previewRequest) errorMessage.value = 'Could not play the note.'
    }
  }

  async function togglePlayback(version: ScoreVersion, bpm: number): Promise<void> {
    if (status.value === 'playing') {
      pausePlayback()
      return
    }

    if (status.value === 'loading') {
      return
    }

    const fromBeginning = position.value.progress >= 1 || position.value.elapsedSeconds === 0
    const startSeconds = fromBeginning
      ? (version.playbackStartBeat ?? 0) * 60 / bpm
      : position.value.elapsedSeconds
    await startFrom(version, bpm, startSeconds, fromBeginning ? toValue(referenceAudio)?.firstNoteSeconds : undefined)
  }

  async function seekPlayback(version: ScoreVersion, bpm: number, startSeconds: number): Promise<void> {
    await startFrom(version, bpm, startSeconds)
  }

  async function changePlaybackTempo(version: ScoreVersion, bpm: number): Promise<void> {
    if (!schedule) {
      schedule = buildPlaybackSchedule(version, bpm)
      position.value = buildPlaybackPosition(schedule, 0)
      return
    }

    if (status.value === 'playing') {
      updatePosition()
    }

    const nextOffsetSeconds = retimePlaybackSeconds(
      position.value.elapsedSeconds,
      schedule.secondsPerBeat,
      bpm,
    )

    if (status.value === 'playing') {
      await startFrom(version, bpm, nextOffsetSeconds)
      return
    }

    schedule = buildPlaybackSchedule(version, bpm)
    playbackOffsetSeconds = nextOffsetSeconds
    position.value = buildPlaybackPosition(schedule, nextOffsetSeconds)
    updateReferencePlaybackRate(bpm)
  }

  async function setPlaybackMode(
    nextMode: PlaybackMode,
    version: ScoreVersion,
    bpm: number,
  ): Promise<void> {
    if (nextMode === mode.value || (nextMode === 'reference' && !toValue(referenceAudio))) {
      return
    }

    if (status.value === 'playing') {
      updatePosition()
    }

    const wasPlaying = status.value === 'playing'
    const startSeconds = position.value.elapsedSeconds
    clearScheduledPlayback()
    mode.value = nextMode
    schedule = buildPlaybackSchedule(version, bpm)
    playbackOffsetSeconds = startSeconds
    position.value = buildPlaybackPosition(schedule, startSeconds)

    if (wasPlaying) {
      await startFrom(version, bpm, startSeconds)
    }
  }

  function pausePlayback(): void {
    if (status.value !== 'playing') {
      return
    }

    updatePosition()
    clearScheduledPlayback()
    status.value = 'paused'
  }

  function stopPlayback(): void {
    requestId += 1
    clearScheduledPlayback()
    status.value = 'idle'
    position.value = schedule ? buildPlaybackPosition(schedule, 0) : { ...EMPTY_POSITION }
    const audio = toValue(referenceAudio)
    if (referencePlayer && audio) {
      referencePlayer.currentTime = Math.max(0, audio.scoreStartSeconds)
    }
  }

  async function startFrom(version: ScoreVersion, bpm: number, startSeconds: number, referenceStart?: number): Promise<void> {
    const currentRequestId = ++requestId
    clearScheduledPlayback()
    status.value = 'loading'
    errorMessage.value = null

    try {
      if (mode.value === 'reference') {
        await startReferencePlayback(version, bpm, startSeconds, currentRequestId, referenceStart)
        return
      }

      const audioContext = await getAudioContext()
      await Promise.all(Object.keys(PIANO_SAMPLE_URLS).map(key => loadSample(audioContext, key)))

      if (currentRequestId !== requestId) {
        return
      }

      startPlayback(audioContext, sampleBuffers, version, bpm, startSeconds)
    } catch {
      handlePlaybackError(currentRequestId)
    }
  }

  async function startReferencePlayback(
    version: ScoreVersion,
    bpm: number,
    requestedStartSeconds: number,
    currentRequestId: number,
    referenceStart?: number,
  ): Promise<void> {
    const audio = toValue(referenceAudio)
    if (!audio) {
      throw new Error('Reference piano audio is unavailable.')
    }

    schedule = buildPlaybackSchedule(version, bpm)
    playbackOffsetSeconds = Math.min(
      Math.max(requestedStartSeconds, 0),
      schedule.totalDurationSeconds,
    )
    if (playbackOffsetSeconds >= schedule.totalDurationSeconds) {
      playbackOffsetSeconds = 0
    }

    referencePlayer ??= new Audio(audio.src)
    referencePlayer.preload = 'auto'
    referencePlayer.preservesPitch = true
    referencePlayer.playbackRate = getReferenceAudioPlaybackRate(audio.sourceBpm, bpm)
    await waitForAudioMetadata(referencePlayer)

    if (currentRequestId !== requestId) {
      return
    }

    referencePlayer.currentTime = Math.max(0, referenceStart ?? getReferenceAudioSeconds(
      audio,
      playbackOffsetSeconds / schedule.secondsPerBeat,
    ))
    position.value = buildPlaybackPosition(schedule, playbackOffsetSeconds)
    await referencePlayer.play()
    status.value = 'playing'
    updateAnimationFrame()
  }

  async function getAudioContext(): Promise<AudioContext> {
    context ??= new AudioContext()
    await context.resume()
    return context
  }

  // Audition one pitch immediately. Playback shares both decoded and in-flight samples.
  function loadSample(audioContext: AudioContext, key: string): Promise<void> | undefined {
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

  function startPlayback(
    audioContext: AudioContext,
    buffers: Map<string, AudioBuffer>,
    version: ScoreVersion,
    bpm: number,
    requestedStartSeconds: number,
  ): void {
    schedule = buildPlaybackSchedule(version, bpm)
    playbackOffsetSeconds = Math.min(Math.max(requestedStartSeconds, 0), schedule.totalDurationSeconds)

    if (playbackOffsetSeconds >= schedule.totalDurationSeconds) {
      playbackOffsetSeconds = 0
    }

    playbackStartedAt = audioContext.currentTime + PLAYBACK_DELAY_SECONDS
    position.value = buildPlaybackPosition(schedule, playbackOffsetSeconds)
    schedule.events
      .filter((event) => event.startSeconds + event.durationSeconds > playbackOffsetSeconds)
      .forEach((event) => scheduleEvent(audioContext, buffers, event))

    const remainingSeconds = schedule.totalDurationSeconds - playbackOffsetSeconds
    completionTimer = setTimeout(finishPlayback, (remainingSeconds + PLAYBACK_DELAY_SECONDS) * 1000)
    status.value = 'playing'
    updateAnimationFrame()
  }

  function updateAnimationFrame(): void {
    updatePosition()

    if (status.value === 'playing') {
      animationFrame = requestAnimationFrame(updateAnimationFrame)
    }
  }

  function updatePosition(): void {
    if (!schedule) {
      return
    }

    if (mode.value === 'reference') {
      const audio = toValue(referenceAudio)
      if (!referencePlayer || !audio) {
        return
      }

      const beatOffset = getReferenceAudioBeatOffset(audio, referencePlayer.currentTime)
      const elapsedSeconds = beatOffset * schedule.secondsPerBeat
      position.value = buildPlaybackPosition(schedule, elapsedSeconds)
      if (elapsedSeconds >= schedule.totalDurationSeconds) {
        finishPlayback()
      }
      return
    }

    if (!context) {
      return
    }

    const playedSeconds = Math.max(0, context.currentTime - playbackStartedAt)
    position.value = buildPlaybackPosition(schedule, playbackOffsetSeconds + playedSeconds)
  }

  function finishPlayback(): void {
    if (!schedule) {
      return
    }

    clearScheduledPlayback()
    position.value = buildPlaybackPosition(schedule, schedule.totalDurationSeconds)
    status.value = 'idle'
  }

  function handlePlaybackError(failedRequestId: number): void {
    if (failedRequestId !== requestId) {
      return
    }

    stopPlayback()
    errorMessage.value = 'Could not load piano samples. Try again.'
  }

  function clearScheduledPlayback(): void {
    previewRequest++
    clearCompletionTimer()
    cancelPositionUpdates()
    stopActiveSources()
    referencePlayer?.pause()
  }

  function updateReferencePlaybackRate(bpm: number): void {
    const audio = toValue(referenceAudio)
    if (referencePlayer && audio) {
      referencePlayer.playbackRate = getReferenceAudioPlaybackRate(audio.sourceBpm, bpm)
      referencePlayer.preservesPitch = true
    }
  }

  function clearCompletionTimer(): void {
    if (completionTimer === null) {
      return
    }

    clearTimeout(completionTimer)
    completionTimer = null
  }

  function cancelPositionUpdates(): void {
    if (animationFrame === null) {
      return
    }

    cancelAnimationFrame(animationFrame)
    animationFrame = null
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
    buffers: Map<string, AudioBuffer>,
    event: PlaybackEvent,
  ): void {
    const relativeStart = Math.max(0, event.startSeconds - playbackOffsetSeconds)
    const skippedDuration = Math.max(0, playbackOffsetSeconds - event.startSeconds)
    const remainingDuration = event.durationSeconds - skippedDuration

    event.pitches.forEach((pitch) => {
      schedulePitch(
        audioContext,
        buffers,
        pitch,
        playbackStartedAt + relativeStart,
        remainingDuration,
        event.velocity,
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
  ): void {
    const key = sampleKey(pitch)
    const buffer = buffers.get(key)
    if (!buffer) {
      throw new Error(`Unsupported piano sample: ${pitch}`)
    }

    const source = audioContext.createBufferSource()
    const gain = audioContext.createGain()
    const releaseStart = startSeconds + Math.max(0, durationSeconds - RELEASE_SECONDS)

    source.buffer = buffer
    if (key !== normalizeSamplePitch(pitch)) source.playbackRate.value = 0.5
    const playbackGain = getPlaybackGain(velocity)
    gain.gain.setValueAtTime(playbackGain, startSeconds)
    gain.gain.setValueAtTime(playbackGain, releaseStart)
    gain.gain.linearRampToValueAtTime(0, startSeconds + durationSeconds)
    source.connect(gain).connect(audioContext.destination)
    source.addEventListener('ended', () => activeSources.delete(source), { once: true })
    source.start(startSeconds)
    source.stop(startSeconds + durationSeconds + 0.02)
    activeSources.add(source)
  }

  onScopeDispose(() => {
    stopPlayback()
    void context?.close()
  })

  return {
    status,
    errorMessage,
    mode,
    position,
    previewPitch,
    togglePlayback,
    seekPlayback,
    changePlaybackTempo,
    setPlaybackMode,
    stopPlayback,
  }
}

function waitForAudioMetadata(audio: HTMLAudioElement): Promise<void> {
  if (audio.readyState >= 1) {
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    const handleLoadedMetadata = () => {
      cleanup()
      resolve()
    }
    const handleError = () => {
      cleanup()
      reject(new Error('Reference piano audio metadata failed to load.'))
    }
    const cleanup = () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
      audio.removeEventListener('error', handleError)
    }

    audio.addEventListener('loadedmetadata', handleLoadedMetadata)
    audio.addEventListener('error', handleError)
  })
}

// The sample bank starts at C1. Play the next octave at half speed for the three lowest keys.
function sampleKey(pitch: string): string {
  return normalizeSamplePitch(pitch).replace(/0$/, '1')
}
