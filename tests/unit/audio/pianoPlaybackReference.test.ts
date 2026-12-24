import { metronomeEnabled } from '../../../shared/salon/performance'
import { effectScope, ref, nextTick } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { usePianoPlayback } from '../../../composables/usePianoPlayback'
import { PIANO_SAMPLE_URLS } from '../../../shared/audio/pianoSamples'
import type { ScoreVersion } from '../../../shared/arrangement/types'

let audio: FakeAudio | null = null

afterEach(() => {
  metronomeEnabled.value = false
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
  volume = 1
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
    measures: [{
      index: 1,
      lyrics: [],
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

test('test_locatePlayback_when_restoring_then_waits_for_play_and_keeps_position_on_pause', async () => {
  // Arrange
  installBrowserAudioStub()
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback({
    src: 'test.wav', scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5],
  }))!
  const version = buildVersion()
  await playback.setPlaybackMode('reference', version, 120)
  // Act
  await playback.locatePlayback(version, 120, .5)
  // Assert
  expect(playback.position.value.progress).toBe(.5)
  expect(audio).toBeNull()
  await playback.togglePlayback(version, 120)
  await playback.locatePlayback(version, 120, .25)
  expect(playback.status.value).toBe('playing')
  playback.pausePlayback()
  expect(playback.status.value).toBe('paused')
  expect(playback.position.value.progress).toBeCloseTo(.25)
  scope.stop()
})

type Player = ReturnType<typeof usePianoPlayback>
const switchTo = (mode: 'score' | 'reference') => (player: Player) => player.setPlaybackMode(mode, buildVersion(), 120)

test.each([
  { condition: 'source_changes_back', commands: [switchTo('score')], mode: 'score', status: 'playing' },
  { condition: 'source_changes_twice', commands: [switchTo('score'), switchTo('reference')], mode: 'reference', status: 'playing' },
  { condition: 'paused', commands: [(player: Player) => player.pausePlayback()], mode: 'reference', status: 'paused' },
  { condition: 'stopped', commands: [(player: Player) => player.stopPlayback()], mode: 'reference', status: 'idle' },
].flatMap(row => [
  { ...row, begun: 'first_play', progress: 0 },
  { ...row, begun: 'playing', progress: row.status === 'idle' ? 0 : .25 },
]))('test_usePianoPlayback_when_commanded_while_the_recording_loads_then_obeys_only_the_last_command ($condition, $begun)', async ({ begun, commands, mode, status, progress }) => {
  // Arrange
  const { advanceTo } = installClickClock({ metadataReady: false })
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback({
    src: 'test.wav', scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5],
  }))!
  const requests: unknown[] = []
  try {
    if (begun === 'playing') {
      await player.togglePlayback(buildVersion(), 120)
      advanceTo(1.55)
    }
    requests.push(switchTo('reference')(player))
    if (begun === 'first_play') requests.push(player.togglePlayback(buildVersion(), 120))
    const before = player.status.value

    // Act
    for (const command of commands) requests.push(command(player))
    audio!.loadMetadata()
    await Promise.all(requests)

    // Assert
    expect(before).toBe('loading')
    expect({ mode: player.mode.value, status: player.status.value, recordingPlays: !audio!.paused })
      .toEqual({ mode, status, recordingPlays: mode === 'reference' && status === 'playing' })
    expect(player.position.value.progress).toBeCloseTo(progress)
  } finally { scope.stop() }
})

test('test_usePianoPlayback_when_recording_reaches_end_then_resets_to_first_beat', async () => {
  // Arrange
  installBrowserAudioStub()
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback({
    src: 'test.wav', scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5, 2],
  }))!
  const version = buildVersion()
  await playback.setPlaybackMode('reference', version, 120)
  await playback.togglePlayback(version,120)
  // Act
  audio!.currentTime=2
  vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](2000)
  // Assert
  expect(playback.status.value).toBe('idle')
  expect(playback.position.value.progress).toBe(0)
  scope.stop()
})

function installClickClock(options: { metadataReady?: boolean } = {}) {
  installBrowserAudioStub(options)
  let now = 1
  const starts: number[] = []
  const stops: number[] = []
  vi.stubGlobal('AudioContext', class {
    get currentTime() { return now }
    async resume() {}
    async close() {}
    async decodeAudioData() { return {} }
    createGain() {
      return {connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }}
    }
    createOscillator() {
      return {frequency: {value:0}, connect: (out: unknown) => out, addEventListener() {},
        start(t:number) { starts.push(t) }, stop(t = now) { stops.push(t) }}
    }
  })
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  return { starts, stops, advanceTo: (seconds: number) => { now = seconds } }
}

test('test_playback_when_tempo_changes_while_loading_then_first_attack_uses_latest_tempo', async () => {
  // Arrange
  installClickClock()
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback())!
  const score = buildVersion()
  try {
    // Act
    const loaded = player.seekPlayback(score, 120, .5)
    await player.changePlaybackTempo(score, 60)
    await loaded

    // Assert
    expect(player.status.value).toBe('playing')
    expect(player.position.value.totalDurationSeconds).toBe(4)
    expect(player.position.value.elapsedSeconds).toBe(1)
  } finally { scope.stop() }
})

test('test_playback_when_reference_clock_lags_after_seek_then_next_click_follows_the_recording', async () => {
  // Arrange
  const { starts, stops, advanceTo } = installClickClock()
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback({
    src: 'test.wav', scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5, 2],
  }))!
  const score = buildVersion()
  try {
    await player.setPlaybackMode('reference', score, 120)
    metronomeEnabled.value = true
    await player.seekPlayback(score, 120, .6)
    await nextTick()
    await Promise.resolve()
    // Act
    advanceTo(1.2)
    audio!.currentTime = .7
    vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](1200)

    // Assert
    expect(stops).toContain(1.2)
    expect(starts.at(-2)).toBeCloseTo(1.5)
  } finally { scope.stop() }
})

test('test_playback_when_metronome_enabled_between_beats_then_schedules_next_beat_and_stops_on_pause', async () => {
  // Arrange
  const { starts, stops, advanceTo } = installClickClock()
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback())!
  try {
    // Act
    await player.togglePlayback(buildVersion(), 120)
    advanceTo(1.32)
    metronomeEnabled.value = true
    await nextTick()
    await Promise.resolve()
    player.pausePlayback()
    // Assert
    expect(starts[0]).toBeCloseTo(1.55)
    expect(stops).toContain(1.32)
  } finally { scope.stop() }
})

test('test_previewPitch_when_sliding_across_cold_keys_then_starts_each_pitch_from_a_nearby_sample', async () => {
  // Arrange
  installBrowserAudioStub()
  const rates: number[] = []
  const fetched: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url)
    return new Response(new ArrayBuffer(4))
  })
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() { return {} }
  })
  vi.stubGlobal('AudioContext', class {
    currentTime = 0
    async resume() {}
    async close() {}
    async decodeAudioData() { return {} }
    createBufferSource() {
      const playbackRate = { value: 1 }
      return {
        playbackRate, connect: (gain: unknown) => gain, addEventListener() {}, stop() {},
        start: () => rates.push(playbackRate.value),
      }
    }
    createGain() {
      return { connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } }
    }
  })
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback())!
  // Act
  await playback.prepareAudition()
  const initial = fetched.length
  for (const pitch of ['A0', 'C4', 'C#4', 'F4', 'C8']) await playback.previewPitch(pitch)
  // Assert
  expect(initial).toBe(15)
  expect(fetched).toHaveLength(initial)
  expect(rates).toHaveLength(5)
  expect(rates[0]).toBeCloseTo(2 ** (-3 / 12))
  expect(rates[1]).toBe(1)
  expect(rates[2]).toBeCloseTo(2 ** (1 / 12))
  expect(rates[3]).toBeCloseTo(2 ** (-1 / 12))
  expect(rates[4]).toBe(1)
  scope.stop()
})

/** The song lasts two seconds, but its recording only one. */
function installShortRecording() {
  installClickClock()
  const track = Object.assign(new FakeAudio('short.wav', true), { duration: 1 })
  vi.stubGlobal('Audio', class { constructor() { return track } })
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback({
    src: track.src, scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5],
  }))!
  return { track, scope, player }
}

test.each([
  { command: 'locatePlayback', move: (player: Player) => player.locatePlayback(buildVersion(), 120, .75) },
  { command: 'seekPlayback', move: (player: Player) => player.seekPlayback(buildVersion(), 120, 1.5) },
])('test_usePianoPlayback_when_placed_after_the_recording_then_pauses_there_and_the_score_can_go_on ($command)', async ({ move }) => {
  // Arrange
  const { track, scope, player } = installShortRecording()
  const read = () => ({ mode: player.mode.value, status: player.status.value, progress: player.position.value.progress, recordingPlays: !track.paused })
  try {
    await switchTo('reference')(player)
    await player.togglePlayback(buildVersion(), 120)

    // Act
    await move(player)
    const placed = read()
    await switchTo('score')(player)
    await player.togglePlayback(buildVersion(), 120)

    // Assert
    expect(placed).toEqual({ mode: 'reference', status: 'paused', progress: .75, recordingPlays: false })
    expect(read()).toEqual({ mode: 'score', status: 'playing', progress: .75, recordingPlays: false })
  } finally { scope.stop() }
})

test('test_setPlaybackMode_when_score_is_past_the_end_of_the_recording_then_returns_to_the_first_beat', async () => {
  // Arrange
  const { track, scope, player } = installShortRecording()
  try {
    await player.seekPlayback(buildVersion(), 120, 1.5)

    // Act
    await switchTo('reference')(player)

    // Assert
    expect(track.paused).toBe(true)
    expect(player.status.value).toBe('idle')
    expect(player.position.value.progress).toBe(0)
  } finally { scope.stop() }
})

test('test_playback_when_audio_failed_during_lid_opening_then_does_not_wait_for_another_error', async () => {
  // Arrange
  installBrowserAudioStub()
  const track = Object.assign(new FakeAudio('broken.wav', false), { error: new Error('Invalid recording') })
  vi.stubGlobal('Audio', class { constructor() { return track } })
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback({
    src: track.src, scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5],
  }))!
  try {
    const score = buildVersion()
    await player.setPlaybackMode('reference', score, 120)
    // Act
    const play = player.togglePlayback(score, 120)
    await vi.waitFor(() => expect(player.status.value).not.toBe('loading'), { timeout: 500 })
    await play
    // Assert
    expect(player.error.value).toBe('samples')
    expect(player.status.value).toBe('idle')
  } finally { scope.stop() }
})

test.each(['ready', 'stopped', 'paused', 'replaced', 'cancelled'] as const)(
  'test_playback_when_opening_is_%s_then_only_current_request_can_start',
  async action => {
    // Arrange
    installClickClock()
    const scope = effectScope()
    const player = scope.run(() => usePianoPlayback())!
    const gate = Promise.withResolvers<boolean>()
    const mock_begin = vi.fn(async () => player.togglePlayback(buildVersion(), 120))
    try {
      // Act
      const opening = player.playAfterOpening(gate.promise, mock_begin)
      if (action === 'stopped') player.stopPlayback()
      if (action === 'paused') player.pausePlayback()
      if (action === 'replaced') await player.togglePlayback(buildVersion(), 120)
      gate.resolve(action !== 'cancelled')
      await opening

      // Assert
      expect(mock_begin).toHaveBeenCalledTimes(action === 'ready' ? 1 : 0)
      expect(player.status.value).toBe(action === 'ready' || action === 'replaced' ? 'playing' : 'idle')
    } finally { scope.stop() }
  },
)

test('test_playback_when_paused_at_the_score_end_then_one_press_restarts_at_the_pickup', async () => {
  // Arrange
  installClickClock()
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback())!
  const version = { ...buildVersion(), playbackStartBeat: 2 }
  try {
    await player.locatePlayback(version, 120, 1)
    expect(player.position.value.progress).toBe(1)
    // Act
    await player.togglePlayback(version, 120)
    // Assert
    expect(player.status.value).toBe('playing')
    expect(player.position.value.elapsedSeconds).toBe(1)
  } finally { scope.stop() }
})

test.each(['seek', 'source', 'both'] as const)(
  'test_playback_when_changing_%s_during_opening_then_plays_once_with_the_latest_choices',
  async change => {
    // Arrange
    installClickClock()
    const scope = effectScope()
    const player = scope.run(() => usePianoPlayback({ src: 'piano.wav', scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5] }))!
    const gate = Promise.withResolvers<boolean>()
    const version = buildVersion()
    const mock_begin = vi.fn(() => player.togglePlayback(version, 120))
    try {
      const opening = player.playAfterOpening(gate.promise, mock_begin)

      // Act
      if (change !== 'source') await player.locatePlayback(version, 120, .5)
      if (change !== 'seek') await player.setPlaybackMode('reference', version, 120)
      expect(player.status.value).not.toBe('playing')
      gate.resolve(true)
      await opening

      // Assert
      expect(mock_begin).toHaveBeenCalledTimes(1)
      expect(player.status.value).toBe('playing')
      expect(player.position.value.progress).toBeCloseTo(change === 'source' ? 0 : .5)
      if (change !== 'seek') expect(audio?.paused).toBe(false)
    } finally { scope.stop() }
  },
)

test('test_playback_when_recording_falls_behind_an_audible_click_then_retimes_only_unplayed_beats', async () => {
  // Arrange
  const { starts, advanceTo } = installClickClock()
  const scope = effectScope()
  const player = scope.run(() => usePianoPlayback({
    src: 'test.wav', scoreStartSeconds: 0, sourceBpm: 120, beatSeconds: [0, .5, 1, 1.5, 2],
  }))!
  const score = buildVersion()
  try {
    await player.setPlaybackMode('reference', score, 120)
    metronomeEnabled.value = true
    await player.seekPlayback(score, 120, .6)
    await nextTick()
    await Promise.resolve()
    expect(starts[0]).toBeCloseTo(1.4)
    const count = starts.length

    // Act: the click at 1.4 has sounded, but the recording has not reached its beat yet.
    advanceTo(1.45)
    audio!.currentTime = .96
    vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](1450)
    advanceTo(1.49)
    audio!.currentTime = .965
    vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0](1490)

    // Assert
    expect(starts.slice(count)).toEqual([expect.closeTo(1.99), expect.closeTo(2.025)])
  } finally { scope.stop() }
})

test('test_usePianoPlayback_when_volume_changes_then_adjusts_live_keys_and_recording_without_restarting', async () => {
  // Arrange
  installBrowserAudioStub()
  const volume = ref(80)
  const mock_start = vi.fn()
  const outputs: GainNode[] = []
  const destination = {}
  vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)))
  vi.stubGlobal('AudioContext', class {
    currentTime = 0
    destination = destination
    async resume() {}
    async close() {}
    async decodeAudioData() { return {} }
    createBufferSource() {
      return { connect: (gain: GainNode) => gain, addEventListener() {}, start: mock_start, stop() {} }
    }
    createGain() {
      return { connect(target: AudioNode) { if (target === destination) outputs.push(this as unknown as GainNode) },
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} } }
    }
  })
  const scope = effectScope()
  const playback = scope.run(() => usePianoPlayback({src:'piano.wav', scoreStartSeconds:0, sourceBpm:120, beatSeconds:[0, .5]}, undefined, volume))!
  // Act
  await playback.previewPitch('D4')
  volume.value = 40
  await nextTick()
  // Assert
  expect(outputs).toHaveLength(1)
  expect(outputs[0]?.gain.value).toBe(.4)
  expect(mock_start).toHaveBeenCalledOnce()
  await playback.setPlaybackMode('reference', buildVersion(), 120)
  await playback.togglePlayback(buildVersion(), 120)
  expect(audio?.volume).toBe(.4)
  volume.value = 0
  await nextTick()
  expect(audio?.volume).toBe(0)
  expect(audio?.paused).toBe(false)
  scope.stop()
})
