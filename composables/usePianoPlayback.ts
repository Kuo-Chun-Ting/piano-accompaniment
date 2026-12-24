import { isPlayingOrLoading, type PlaybackStatus } from '~/shared/audio/playbackStatus'
import { usePlaybackOutput } from '~/shared/audio/playbackOutput'
import { createSampler } from '~/shared/audio/sampler'
import { BEATS_PER_MEASURE, type Attack } from '~/shared/arrangement/scoreTimeline'
import { positionBeat } from '~/shared/roll/playhead'
import { metronomeEnabled, clickSchedule, warmKeyboard } from '~/shared/salon/performance'
import { watch, toValue, type MaybeRefOrGetter } from 'vue'
import type { ScoreVersion } from '~/shared/arrangement/types'
import type { ErrorCode } from '~/shared/ui/language'
import {
  buildPlaybackPosition,
  buildPlaybackSchedule,
  type PlaybackPosition,
  type PlaybackSchedule,
} from '~/shared/audio/playbackSchedule'
import {
  getReferenceAudioBeatOffset,
  getReferenceAudioPlaybackRate,
  getReferenceAudioSeconds,
  type ReferenceAudio,
} from '~/shared/audio/referenceAudio'

export type PlaybackMode = 'score' | 'reference'

const PLAYBACK_DELAY_SECONDS = 0.05
const CLICK_DRIFT_SECONDS = 0.025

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
  timeline?: () => Attack[],
  volume: MaybeRefOrGetter<number> = 100,
) {
  const status = ref<PlaybackStatus>('idle')
  // A seek has a beat to show immediately. A cold start has no performance yet.
  const loadingFromRest = ref(false)
  const awaitingStart = computed(() => status.value === 'loading' && loadingFromRest.value)
  const mode = ref<PlaybackMode>('score')
  const error = ref<ErrorCode | ''>('')
  const position = ref<PlaybackPosition>({ ...EMPTY_POSITION })
  const output = usePlaybackOutput(volume)
  const sampler = createSampler(output)
  let context: AudioContext | null = null
  let referencePlayer: HTMLAudioElement | null = null
  let plannedVersion: ScoreVersion | undefined
  let schedule: PlaybackSchedule | null = null
  let completionTimer: ReturnType<typeof setTimeout> | null = null
  let animationFrame: number | null = null
  let playbackStartedAt = 0
  let playbackOffsetSeconds = 0
  let requestId = 0
  const wantsPlayback = computed(() => isPlayingOrLoading(status.value))

  watch(() => toValue(volume), level => {
    if (referencePlayer) referencePlayer.volume = level / 100
  })

  function plan(version: ScoreVersion, bpm: number): PlaybackSchedule {
    if (schedule && version === plannedVersion && schedule.secondsPerBeat === 60 / bpm) return schedule
    plannedVersion = version
    schedule = buildPlaybackSchedule(version, bpm, timeline?.())
    return schedule
  }

  function moveTo(next: PlaybackSchedule, beat: number): void {
    playbackOffsetSeconds = Math.max(0, Math.min(beat * next.secondsPerBeat, next.totalDurationSeconds))
    position.value = buildPlaybackPosition(next, playbackOffsetSeconds)
  }

  const clicks = new Set<OscillatorNode>()
  let clickAnchor: { clock: number; track: number; soundedThrough: number } | undefined
  function stopClicks(): void {
    for (const oscillator of clicks) oscillator.stop()
    clicks.clear()
    clickAnchor = undefined
  }

  // Schedule against the same clock as the notes. A hidden view can miss animation frames.
  function cueClicks(soundedThrough = 0): void {
    stopClicks()
    if (!metronomeEnabled.value || !schedule || status.value !== 'playing') return
    if (!context) {
      void getAudioContext().then(() => cueClicks()).catch(() => { metronomeEnabled.value = false })
      return
    }
    const clock = context
    const now = clock.currentTime
    const seconds = schedule.secondsPerBeat
    const guide = mode.value === 'reference' ? toValue(referenceAudio) : undefined
    const track = guide && referencePlayer
    if (track) clickAnchor = { clock: now, track: track.currentTime, soundedThrough }
    const position = guide && track ? getReferenceAudioBeatOffset(guide, Math.max(track.currentTime, soundedThrough))
      : (playbackOffsetSeconds + Math.max(0, now - playbackStartedAt)) / seconds
    const first = clickSchedule(position, 60 / seconds, Math.max(now, playbackStartedAt))
    for (let n = first.beat; n * seconds < schedule.totalDurationSeconds - 1e-6; n++) {
      const at = guide && track ? now + (getReferenceAudioSeconds(guide, n) - track.currentTime) / track.playbackRate
        : first.time + (n - first.beat) * seconds
      if (at < now - 0.002) continue
      const click = clock.createOscillator()
      const volume = clock.createGain()
      click.frequency.value = n % BEATS_PER_MEASURE === 0 ? 1220 : 890
      volume.gain.setValueAtTime(.065, at)
      volume.gain.linearRampToValueAtTime(0, at + .032)
      click.connect(volume).connect(output(clock))
      click.addEventListener('ended', () => clicks.delete(click), {once:true})
      clicks.add(click)
      click.start(at)
      click.stop(at + .035)
    }
  }
  watch(metronomeEnabled, () => cueClicks())

  // Unlock audio on the original tap, before the lid starts moving on iOS.
  async function playAfterOpening(ready: Promise<boolean>, begin: () => Promise<void>): Promise<void> {
    const id = ++requestId
    prepare()
    if (await ready && id === requestId) await begin()
  }

  function prepare(): void {
    void getAudioContext().catch(() => {})
    const audio = toValue(referenceAudio)
    if (mode.value !== 'reference' || !audio || status.value === 'playing') return
    referencePlayer ??= new Audio(audio.src)
    referencePlayer.load()
  }
  const { prepareAudition } = sampler
  if (import.meta.client) {
    warmKeyboard.value = prepareAudition
  }

  async function previewPitch(pitch: string): Promise<void> {
    if (wantsPlayback.value) return
    const id = requestId
    try {
      error.value = ''
      await sampler.preview(pitch, getAudioContext)
    } catch {
      if (requestId === id) error.value = 'note'
    }
  }

  async function togglePlayback(version: ScoreVersion, bpm: number): Promise<void> {
    if (wantsPlayback.value) return pausePlayback()
    const beginning = status.value === 'idle' || (mode.value === 'score' && position.value.progress >= 1)
    const beat = beginning ? version.playbackStartBeat ?? 0 : positionBeat(position.value)
    const first = beginning ? toValue(referenceAudio)?.firstNoteSeconds : undefined
    await startFrom(version, bpm, beat, 'play', first)
  }

  async function seekPlayback(version: ScoreVersion, bpm: number, seconds: number): Promise<void> {
    await startFrom(version, bpm, seconds * bpm / 60, 'seek')
  }

  async function locatePlayback(version: ScoreVersion, bpm: number, progress: number): Promise<void> {
    const beat = progress * version.measures.length * BEATS_PER_MEASURE
    if (wantsPlayback.value) return startFrom(version, bpm, beat, 'seek')
    // Stop an audition, but let an opening lid finish the pending play at the new beat.
    sampler.stop()
    moveTo(plan(version, bpm), beat)
    status.value = 'paused'
  }

  async function changePlaybackTempo(version: ScoreVersion, bpm: number): Promise<void> {
    if (status.value === 'playing') updatePosition()
    const beat = positionBeat(position.value)
    if (wantsPlayback.value) return startFrom(version, bpm, beat, 'retime')
    moveTo(plan(version, bpm), beat)
    updateReferencePlaybackRate(bpm)
  }

  async function setPlaybackMode(next: PlaybackMode, version: ScoreVersion, bpm: number): Promise<void> {
    if (next === mode.value || (next === 'reference' && !toValue(referenceAudio))) return
    if (status.value === 'playing') updatePosition()
    const beat = positionBeat(position.value)
    mode.value = next
    if (wantsPlayback.value) return startFrom(version, bpm, beat, 'switch')
    sampler.stop()
    moveTo(plan(version, bpm), beat)
  }

  function pausePlayback(): void {
    if (status.value === 'playing') updatePosition()
    cancelPlayback()
    if (status.value !== 'idle') status.value = 'paused'
  }

  function stopPlayback(): void {
    cancelPlayback()
    status.value = 'idle'
    if (schedule) moveTo(schedule, 0)
  }

  type StartReason = 'play' | 'seek' | 'switch' | 'retime'

  async function startFrom(version: ScoreVersion, bpm: number, beat: number, reason: StartReason, first?: number): Promise<void> {
    cancelPlayback()
    const id = requestId
    error.value = ''
    if (reason === 'seek') loadingFromRest.value = false
    else if (status.value !== 'loading') loadingFromRest.value = status.value === 'idle'
    status.value = 'loading'
    try {
      const next = plan(version, bpm)
      moveTo(next, beat)
      if (mode.value === 'reference') return await startReferencePlayback(bpm, id, reason, first)
      if (position.value.progress >= 1) return finishPlayback()
      const clock = await getAudioContext()
      await sampler.load(clock)
      if (id === requestId) startPlayback(clock, next)
    } catch {
      handlePlaybackError(id)
    }
  }

  async function startReferencePlayback(
    bpm: number,
    currentRequestId: number,
    reason: StartReason,
    referenceStart?: number,
  ): Promise<void> {
    const audio = toValue(referenceAudio)
    if (!audio) {
      throw new Error('Reference piano audio is unavailable.')
    }

    referencePlayer ??= new Audio(audio.src)
    referencePlayer.volume = toValue(volume) / 100
    referencePlayer.preload = 'auto'
    updateReferencePlaybackRate(bpm)
    await waitForAudioMetadata(referencePlayer)

    if (currentRequestId !== requestId || !schedule) {
      return
    }

    const start = Math.max(0, referenceStart ?? getReferenceAudioSeconds(
      audio,
      playbackOffsetSeconds / schedule.secondsPerBeat,
    ))
    // Browsers can rewind an ended recording on play(). Do not replay it
    // when the score has trailing bars beyond the available audio.
    if (start >= referencePlayer.duration) {
      if (reason === 'switch') finishPlayback()
      else pausePlayback()
      return
    }
    referencePlayer.addEventListener('ended', finishPlayback)
    referencePlayer.currentTime = start
    await referencePlayer.play()
    if (requestId !== currentRequestId) return
    status.value = 'playing'
    cueClicks()
    updateAnimationFrame()
  }

  async function getAudioContext(): Promise<AudioContext> {
    context ??= new AudioContext()
    await context.resume()
    return context
  }

  function startPlayback(audioContext: AudioContext, plan: PlaybackSchedule): void {
    playbackStartedAt = audioContext.currentTime + PLAYBACK_DELAY_SECONDS
    sampler.play(audioContext, plan, playbackStartedAt, playbackOffsetSeconds)

    const remainingSeconds = plan.totalDurationSeconds - playbackOffsetSeconds
    completionTimer = setTimeout(finishPlayback, (remainingSeconds + PLAYBACK_DELAY_SECONDS) * 1000)
    status.value = 'playing'
    cueClicks()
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

      // A seek can resolve before the media clock moves. Realign queued clicks
      // once the recording advances, without replaying the beat it stalled on.
      const time = referencePlayer.currentTime
      if (clickAnchor && context && time > clickAnchor.track) {
        const elapsed = context.currentTime - clickAnchor.clock
        const expected = clickAnchor.track + elapsed * referencePlayer.playbackRate
        if (Math.abs(expected - time) > CLICK_DRIFT_SECONDS * referencePlayer.playbackRate) {
          // Even when the recording stalls twice, the previous schedule has already sounded this far.
          cueClicks(Math.max(clickAnchor.soundedThrough, expected))
        }
      }
      const beatOffset = getReferenceAudioBeatOffset(audio, time)
      const elapsedSeconds = Math.max(playbackOffsetSeconds, beatOffset * schedule.secondsPerBeat)
      position.value = buildPlaybackPosition(schedule, elapsedSeconds)
      if (referencePlayer.ended || elapsedSeconds >= schedule.totalDurationSeconds) {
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
    stopPlayback()
  }

  function handlePlaybackError(failedRequestId: number): void {
    if (failedRequestId !== requestId) {
      return
    }

    if (referencePlayer?.error) referencePlayer = null
    stopPlayback()
    error.value = 'samples'
  }

  function cancelPlayback(): void {
    requestId++
    stopClicks()
    clearCompletionTimer()
    cancelPositionUpdates()
    sampler.stop()
    referencePlayer?.removeEventListener('ended', finishPlayback)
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

  onScopeDispose(() => {
    if (warmKeyboard.value === prepareAudition) warmKeyboard.value = undefined
    stopPlayback()
    void context?.close()
  })

  return {
    status,
    awaitingStart,
    error,
    mode,
    position,
    previewPitch,
    prepareAudition,
    playAfterOpening,
    togglePlayback,
    seekPlayback,
    pausePlayback,
    locatePlayback,
    changePlaybackTempo,
    setPlaybackMode,
    stopPlayback,
  }
}

function waitForAudioMetadata(audio: HTMLAudioElement): Promise<void> {
  // Preloading can fail while the lid is still opening.
  if (audio.error) return Promise.reject(audio.error)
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
