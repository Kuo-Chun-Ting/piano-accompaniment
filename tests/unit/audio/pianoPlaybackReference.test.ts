import { effectScope, ref } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { usePianoPlayback } from '../../../composables/usePianoPlayback'
import { PIANO_SAMPLE_URLS } from '../../../shared/audio/pianoSamples'
import type { ScoreVersion } from '../../../shared/arrangement/types'

let audio: FakeAudio | null = null

afterEach(() => {
  vi.unstubAllGlobals()
  audio = null
})

test('test_usePianoPlayback_when_reference_mode_plays_seeks_and_changes_tempo_then_keeps_shared_timeline', async () => {
  // Arrange
  installBrowserAudioStub()
  const referenceAudio = ref({
    src: 'piano.wav',
    scoreStartSeconds: 8.79,
    sourceBpm: 120,
    beatSeconds: [8.79, 9.61, 10.48, 11.29],
  })
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback(referenceAudio))!
  const version = buildVersion()

  // Act
  await playback.setPlaybackMode('reference', version, 120)
  await playback.togglePlayback(version, 120)
  await playback.seekPlayback(version, 120, 1)
  await playback.changePlaybackTempo(version, 96)

  // Assert
  expect(playback.mode.value).toBe('reference')
  expect(audio?.src).toContain('piano.wav')
  expect(audio?.currentTime).toBeCloseTo(10.48)
  expect(audio?.playbackRate).toBe(0.8)
  expect(audio?.preservesPitch).toBe(true)
  scope.stop()
})

test('test_usePianoPlayback_when_reference_metadata_is_delayed_then_seeks_after_metadata_loads', async () => {
  // Arrange
  installBrowserAudioStub({ metadataReady: false })
  const referenceAudio = ref({
    src: 'piano.wav',
    scoreStartSeconds: 8.79,
    sourceBpm: 120,
    beatSeconds: [8.79, 9.61, 10.48, 11.29],
  })
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback(referenceAudio))!
  const version = buildVersion()

  // Act
  await playback.setPlaybackMode('reference', version, 120)
  const seekPromise = playback.seekPlayback(version, 120, 1)
  audio?.loadMetadata()
  await seekPromise

  // Assert
  expect(audio?.currentTime).toBeCloseTo(10.48)
  expect(audio?.paused).toBe(false)
  scope.stop()
})

function installBrowserAudioStub(options: { metadataReady?: boolean } = {}): void {
  class AudioStub extends FakeAudio {
    constructor(src: string) {
      super(src, options.metadataReady ?? true)
      audio = this
    }
  }
  vi.stubGlobal('Audio', AudioStub)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
}

class FakeAudio {
  readyState: number
  playbackRate = 1
  preservesPitch = false
  preload = ''
  paused = true
  private seconds = 0
  private readonly listeners = new Map<string, Set<EventListener>>()

  constructor(public src: string, metadataReady: boolean) {
    this.readyState = metadataReady ? 1 : 0
  }

  get currentTime(): number {
    return this.seconds
  }

  set currentTime(value: number) {
    if (this.readyState >= 1) {
      this.seconds = value
    }
  }

  async play(): Promise<void> {
    this.paused = false
  }

  pause(): void {
    this.paused = true
  }

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener)
  }

  loadMetadata(): void {
    this.readyState = 1
    this.listeners.get('loadedmetadata')?.forEach((listener) => listener(new Event('loadedmetadata')))
  }
}

function buildVersion(): ScoreVersion {
  return {
    level: 'rich',
    measures: [{
      sectionId: 'test',
      sectionLabel: 'Test',
      index: 1,
      chordSymbols: [],
      lyrics: [],
      intensity: 'medium',
      staves: [
        {
          id: 'treble',
          clef: 'treble',
          voices: [{ id: 'treble-1', events: [{ startBeat: 1, durationBeats: 4, notes: [] }] }],
        },
        {
          id: 'bass',
          clef: 'bass',
          voices: [{ id: 'bass-1', events: [{ startBeat: 1, durationBeats: 4, notes: [] }] }],
        },
      ],
    }],
  }
}

test('test_usePianoPlayback_when_starting_pickup_then_plays_first_attack_and_preserves_explicit_seeks', async () => {
  // Arrange
  installBrowserAudioStub()
  const scope = effectScope()
  const reference = { src: 'piano.wav', scoreStartSeconds: 2.89, sourceBpm: 90,
    beatSeconds: [2.89, 3.55, 4.21, 4.87, 5.53], firstNoteSeconds: 4.205 }
  const version = { ...buildVersion(), playbackStartBeat: 2 }
  const playback = scope.run(() => usePianoPlayback(ref(reference)))!
  // Act
  await playback.setPlaybackMode('reference', version, 90)
  await playback.togglePlayback(version, 90)
  const initialSeconds = audio?.currentTime
  await playback.seekPlayback(version, 90, 0)
  // Assert
  expect(initialSeconds).toBeCloseTo(4.205, 5)
  expect(audio?.currentTime).toBeCloseTo(2.89)
  scope.stop()
})

test('test_previewPitch_when_repeating_then_loads_only_requested_samples_and_reuses_them_in_playback', async () => {
  // Arrange
  installBrowserAudioStub()
  const mock_start = vi.fn()
  const mock_fetch = vi.fn(async (_url: string) => new Response(new ArrayBuffer(1)))
  vi.stubGlobal('fetch', mock_fetch)
  vi.stubGlobal('AudioContext', class {
    currentTime = 0
    async resume() {}
    async close() {}
    async decodeAudioData() { return {} }
    createBufferSource() {
      return { connect: (gain: unknown) => gain, addEventListener() {}, start: mock_start, stop() {} }
    }
    createGain() {
      return { connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } }
    }
  })
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback())!

  // Act
  for (const pitch of ['D4', 'E4', 'D4']) await playback.previewPitch(pitch)
  expect(mock_start).toHaveBeenCalledTimes(3)
  const previewUrls = mock_fetch.mock.calls.map(([url]) => url)
  await playback.togglePlayback(buildVersion(), 120)

  // Assert
  expect(previewUrls).toEqual([PIANO_SAMPLE_URLS.D4, PIANO_SAMPLE_URLS.E4])
  expect(playback.status.value).toBe('playing')
  for (const sample of previewUrls) expect(mock_fetch.mock.calls.filter(([url]) => url === sample)).toHaveLength(1)
  scope.stop()
})
