// @vitest-environment nuxt
import { expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import RollStage from '../../components/RollStage.vue'
import type { Director, RollMachine } from '../../composables/useRollMachine'
import { createPerformance } from '../../shared/audio/performanceState'
import type { PlaybackPosition } from '../../shared/audio/playbackSchedule'
import { positionBeat } from '../../shared/roll/playhead'
import { placeRoll } from '../../shared/roll/rollGeometry'
import { readHoles, type Hole } from '../../shared/roll/rollNotes'
import type { RollPlayer } from '../../shared/roll/rollPlayer'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

// The test browser has no audio device.
const { stub_touch, mock_createTouch } = vi.hoisted(() => {
  const stub_touch = { stop: vi.fn(), load: vi.fn(), strike: vi.fn(), dispose: vi.fn() }
  return { stub_touch, mock_createTouch: vi.fn((_output: (context: AudioContext) => GainNode) => stub_touch) }
})
vi.mock('../../shared/roll/pianoTouch', () => ({ createPianoTouch: mock_createTouch }))

const BARS = 12

function buildPosition(measureIndex = 0, measureProgress = 0): PlaybackPosition {
  return { elapsedSeconds: measureIndex * 2, totalDurationSeconds: 24, progress: 0, measureIndex, measureProgress, beat: 1, activeEventIds: [] }
}

/** The machine without 3D. `frame` runs what it would run each frame. */
function createStubMachine() {
  let director: Director | undefined
  const machine = {
    canvas: ref<HTMLCanvasElement>(), scene: shallowRef(), failed: ref(true), day: ref(false),
    layout: shallowRef({ ...placeRoll({ ceiling: 0, line: 525, keys: { left: 0, width: 1040 } }), beatPixels: 50 }),
    hang: vi.fn(), blank: vi.fn(), windAway: vi.fn(), windIn: vi.fn(), redraw: vi.fn(), place: vi.fn(), slide: vi.fn(),
    direct: (next: Director | undefined) => { director = next },
  } as unknown as RollMachine
  const frame = async (milliseconds = 16): Promise<number | null | undefined> => {
    const beat = director?.(milliseconds / 1000)
    await flushPromises()
    return beat
  }
  return { machine, frame }
}

function createStubPlayer(change: Partial<RollPlayer> = {}): RollPlayer {
  const stage = document.createElement('div')
  stage.innerHTML = '<div data-layout-ready="true"></div>'
  const { version } = buildAudioScoreFixture()
  // The real player also has its new position at once.
  const moveTo = (progress: number): void => {
    const bars = progress * BARS
    player.position = buildPosition(Math.floor(bars), bars % 1)
  }
  const player: RollPlayer = reactive({
    version, holes: readHoles(version), title: '楓', position: buildPosition(), performance: undefined, durationSeconds: 24, status: 'paused', mode: 'score',
    bpm: 120, sourceBpm: 120, error: '', editing: false, stage, instrument: null, keys: undefined, playPause: vi.fn(), stop: vi.fn(), play: vi.fn(),
    pause: vi.fn(() => { player.status = 'paused' }), locate: vi.fn(async (progress: number) => moveTo(progress)),
    scroll: vi.fn((progress: number) => { player.status = 'paused'; moveTo(progress) }), showPassed: vi.fn(),
    seekMeasure: vi.fn(), setTempo: vi.fn(), setMode: vi.fn(), preview: vi.fn(), beginEdit: vi.fn(), ...change,
  })
  return player
}

async function mountStage(player = createStubPlayer(), props: Record<string, unknown> = {}) {
  const { machine, frame } = createStubMachine()
  const wrapper: VueWrapper = await mountSuspended(RollStage, { props: { machine, player, reading: false, hidden: false, ...props } })
  return { wrapper, frame, player, machine }
}

test('test_RollStage_when_playing_then_paper_follows_the_player', async () => {
  // Arrange
  const { wrapper, frame, player } = await mountStage(createStubPlayer({ status: 'playing' }))

  // Act
  player.position = buildPosition(2, 0.5)
  const beat = await frame()

  // Assert
  expect(beat).toBe(10)
  expect(wrapper.get('.map-place .bar').text()).toBe('3 / 12')
  wrapper.unmount()
})

const E4 = { id: 'treble:E4:2', midi: 64, staff: 'treble' as const, start: 2, end: 2.25 }

test.each([
  { condition: 'playing', status: 'playing' as const, position: buildPosition(1, 0.25), beat: 5, passed: [], lit: ['bass', 'treble'] },
  { condition: 'paper_passed_a_key', status: 'paused' as const, position: buildPosition(1, 0.25), beat: 5, passed: [E4], lit: ['bass', 'treble', 'treble'] },
  { condition: 'about_to_repeat', status: 'playing' as const, position: buildPosition(1, 0.98), beat: 7.92, passed: [], lit: [] },
])('test_RollStage_when_keys_are_pressed_then_lights_exactly_their_holes_in_the_bar ($condition)', async ({ status, position, beat, passed, lit }) => {
  // Arrange
  const { wrapper, player } = await mountStage()
  const read = () => wrapper.findAll('.roll-reader b').map(hole => hole.attributes('data-hand')).sort()
  const waiting = read()

  // Act
  Object.assign(player, { status, position, performance: createPerformance(player.version)(beat, passed) })
  await flushPromises()

  // Assert
  expect(waiting).toEqual([])
  expect(read()).toEqual(lit)
  wrapper.unmount()
})

test('test_RollStage_when_bar_is_chosen_then_moves_the_player_without_starting_it', async () => {
  // Arrange
  const { wrapper, player } = await mountStage()

  // Act
  for (let i = 0; i < 3; i++) await wrapper.get('.map').trigger('keydown', { key: 'ArrowUp' })

  // Assert
  expect(wrapper.get('.map').attributes('aria-valuenow')).toBe('4')
  expect(player.locate).toHaveBeenLastCalledWith(0.25)
  expect(player.play).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStage_when_paper_is_wheeled_then_moves_the_player_at_once', async () => {
  // Arrange
  const { wrapper, player } = await mountStage()

  // Act: 200 pixels are 4 beats on this paper.
  await wrapper.get('.paper').trigger('wheel', { deltaY: -200 })

  // Assert
  expect(player.scroll).toHaveBeenCalledExactlyOnceWith(4 / 48)
  expect(wrapper.get('.map-place .bar').text()).toBe('2 / 12')
  wrapper.unmount()
})

type Stage = Awaited<ReturnType<typeof mountStage>>
/** Every set of passed keys the player was asked to show. */
function readPassed({ player }: Stage): Hole[][] {
  return vi.mocked(player.showPassed).mock.calls.map(([passed]) => passed)
}
const pointer = (clientY: number) => ({ pointerId: 1, button: 0, isPrimary: true, clientY })
async function drag({ wrapper }: Stage, ...heights: number[]): Promise<void> {
  const paper = wrapper.get<HTMLElement>('.paper')
  paper.element.setPointerCapture = vi.fn()
  await paper.trigger('pointerdown', pointer(0))
  for (const height of heights) await paper.trigger('pointermove', pointer(height))
}
async function wheel({ wrapper }: Stage, deltaY: number): Promise<void> {
  await wrapper.get('.paper').trigger('wheel', { deltaY })
}
/** The paper goes on by itself after it is let go. */
async function throwPaper(stage: Stage): Promise<void> {
  await drag(stage, 100)
  await stage.wrapper.get('.paper').trigger('pointerup', pointer(100))
  await stage.frame(50)
}
async function runFrames(stage: Stage, count: number): Promise<void> {
  for (let frames = 0; frames < count; frames++) await stage.frame(50)
}

test.each([
  { movement: 'dragged', move: (stage: Stage) => drag(stage, 650) },
  { movement: 'wheeled', move: (stage: Stage) => wheel(stage, -650) },
  { movement: 'let_go_while_moving', move: async (stage: Stage) => {
    await throwPaper(stage)
    await runFrames(stage, 60)
  } },
])('test_RollStage_when_paper_is_moved_by_hand_then_presses_every_key_it_passes ($movement)', async ({ move }) => {
  // Arrange
  const stage = await mountStage()

  // Act
  await move(stage)

  // Assert: the fixture starts one note for each hand in every bar.
  const reached = positionBeat(stage.player.position)
  const passed = new Set(readPassed(stage).flat().map(hole => hole.id))
  expect(reached).toBeGreaterThan(8)
  expect(passed.size).toBe(2 * Math.floor(reached / 4))
  stage.wrapper.unmount()
})

test('test_RollStage_when_keys_were_passed_then_lets_them_up_without_moving_the_player_again', async () => {
  // Arrange
  const stage = await mountStage()
  await drag(stage, 250)
  const down = readPassed(stage).at(-1)

  // Act
  await runFrames(stage, 3)

  // Assert
  expect(down).toMatchObject([{ start: 4 }, { start: 4 }])
  expect(readPassed(stage).at(-1)).toEqual([])
  expect(stage.player.scroll).toHaveBeenCalledExactlyOnceWith(5 / 48)
  stage.wrapper.unmount()
})

test.each([
  { change: 'to_score', leave: ({ wrapper }: Stage) => wrapper.setProps({ reading: true }) },
  { change: 'to_room', leave: ({ wrapper }: Stage) => wrapper.setProps({ hidden: true }) },
  { change: 'played', leave: ({ player }: Stage) => { player.status = 'loading' } },
  { change: 'stopped', leave: ({ player }: Stage) => { Object.assign(player, { status: 'idle', position: buildPosition() }) }, rests: 0 },
  { change: 'moved_by_the_controls', leave: ({ player }: Stage) => { player.position = buildPosition(9) }, rests: 36 },
])('test_RollStage_when_music_or_view_changes_while_the_paper_still_moves_then_lets_go_of_it ($change)', async ({ leave, rests }) => {
  // Arrange
  const stage = await mountStage()
  await throwPaper(stage)
  const beat = positionBeat(stage.player.position)
  stub_touch.strike.mockClear()
  vi.mocked(stage.player.scroll).mockClear()

  // Act
  await leave(stage)
  await flushPromises()
  await runFrames(stage, 20)

  // Assert
  expect(beat).toBeGreaterThan(2)
  expect(positionBeat(stage.player.position)).toBe(rests ?? beat)
  expect(stage.player.scroll).not.toHaveBeenCalled()
  expect(stub_touch.strike).not.toHaveBeenCalled()
  stage.wrapper.unmount()
})

test('test_RollStage_when_paper_is_touched_without_moving_then_song_has_still_not_started', async () => {
  // Arrange
  const stage = await mountStage(createStubPlayer({ status: 'idle' }))

  // Act
  await drag(stage, 0)
  await wheel(stage, 100)

  // Assert
  expect(stage.player.status).toBe('idle')
  expect(stage.player.scroll).not.toHaveBeenCalled()
  stage.wrapper.unmount()
})

test('test_RollStage_when_beat_comes_back_a_rounding_error_early_then_strikes_each_key_once', async () => {
  // Arrange: the player keeps its place in seconds.
  const player = createStubPlayer()
  player.scroll = vi.fn((progress: number) => { player.position = buildPosition(Math.floor(progress * BARS), progress * BARS % 1 - 1e-12) })
  const stage = await mountStage(player)
  stub_touch.strike.mockClear()

  // Act: 200 pixels reach the second bar exactly, and 50 more leave it.
  await drag(stage, 200, 250)

  // Assert
  expect(stub_touch.strike).toHaveBeenCalledTimes(2)
  stage.wrapper.unmount()
})

test('test_RollStage_when_recording_is_chosen_then_moving_the_paper_presses_keys_without_a_sound', async () => {
  // Arrange
  const stage = await mountStage(createStubPlayer({ mode: 'reference' }))
  stub_touch.strike.mockClear()

  // Act
  await drag(stage, 650)

  // Assert: the notes start in bars 2, 3 and 4.
  expect(positionBeat(stage.player.position)).toBe(13)
  expect(readPassed(stage).at(-1)!.map(hole => hole.start).sort((a, b) => a - b)).toEqual([4, 4, 8, 8, 12, 12])
  expect(stub_touch.strike).not.toHaveBeenCalled()
  stage.wrapper.unmount()
})

test('test_RollStage_when_volume_changes_then_keys_that_still_sound_follow_it', async () => {
  // Arrange
  const { wrapper } = await mountStage(undefined, { volume: 80 })
  const stub_context = { destination: {}, createGain: () => ({ gain: { value: 1 }, connect: vi.fn() }) } as unknown as AudioContext
  const { gain } = mock_createTouch.mock.lastCall![0](stub_context)
  const before = gain.value

  // Act
  await wrapper.setProps({ volume: 0 })

  // Assert
  expect(before).toBe(.8)
  expect(gain.value).toBe(0)
  wrapper.unmount()
})

/** The map is 480 pixels high, ten for each beat, and its end is at the top. */
async function dragMap({ wrapper }: Stage, ...beats: number[]): Promise<void> {
  const map = wrapper.get<HTMLElement>('.map')
  map.element.setPointerCapture = vi.fn()
  wrapper.get('.map svg').element.getBoundingClientRect = () => new DOMRect(0, 0, 40, 480)
  for (const [i, beat] of beats.entries()) await map.trigger(i ? 'pointermove' : 'pointerdown', { ...pointer(480 - beat * 10), buttons: 1 })
}

test.each([
  { gesture: 'dragged', plays: 1, move: (stage: Stage) => drag(stage, 100, 200), release: '.paper' },
  { gesture: 'map_dragged', plays: 1, move: (stage: Stage) => dragMap(stage, 6, 8), release: '.map' },
  { gesture: 'wheeled', plays: 0, move: async (stage: Stage) => { await wheel(stage, -100); await wheel(stage, -100) }, release: '.paper' },
].flatMap(row => (['playing', 'loading'] as const).map(status => ({ ...row, status }))),
)('test_RollStage_when_moved_by_hand_while_the_music_is_on_then_pauses_and_only_a_released_drag_plays_on ($gesture, $status)', async ({ move, release, plays, status }) => {
  // Arrange
  const stage = await mountStage(createStubPlayer({ status, position: buildPosition(1) }))
  const { player, wrapper } = stage

  // Act
  await move(stage)
  const held = { status: player.status, beat: positionBeat(player.position), played: vi.mocked(player.play).mock.calls.length }
  await wrapper.get(release).trigger('pointerup', pointer(200))

  // Assert
  expect(held).toEqual({ status: 'paused', beat: expect.closeTo(8), played: 0 })
  expect(vi.mocked(player.play).mock.calls).toEqual(plays ? [[expect.closeTo(8 / 48)]] : [])
  expect(player.pause).toHaveBeenCalledOnce()
  expect(player.scroll).toHaveBeenCalledTimes(2)
  expect(player.locate).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStage_when_paper_is_wheeled_during_playback_then_keeps_the_first_turn_of_the_wheel', async () => {
  // Arrange: pausing reads the clock once more, so the player moves a little by itself.
  const player = createStubPlayer({ status: 'playing', position: buildPosition(2) })
  player.pause = vi.fn(() => Object.assign(player, { status: 'paused', position: buildPosition(2, 0.01) }))
  const { wrapper, frame } = await mountStage(player)
  await frame()

  // Act
  await wrapper.get('.paper').trigger('wheel', { deltaY: -200 })
  const beat = await frame(200)

  // Assert: 200 pixels are 4 beats, counted from where the music paused.
  expect(beat).toBeCloseTo(12.04)
  wrapper.unmount()
})

test('test_RollStage_when_controls_move_a_paused_song_then_paper_goes_there', async () => {
  // Arrange
  const { wrapper, frame, player } = await mountStage()

  // Act
  player.position = buildPosition(6)
  await flushPromises()
  const beat = await frame()

  // Assert
  expect(beat).toBe(24)
  expect(player.locate).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStage_when_hidden_behind_the_room_then_stops_drawing_and_keeps_its_side', async () => {
  // Arrange
  const { wrapper, frame } = await mountStage(createStubPlayer({ status: 'playing' }), { hidden: true, reading: true })

  // Act
  const hidden = await frame()
  await wrapper.setProps({ reading: false })
  await frame()
  await wrapper.setProps({ hidden: false })
  const shown = await frame()

  // Assert
  expect(hidden).toBeNull()
  expect(shown).toBe(0)
  expect(wrapper.get('.roll-stage').classes()).not.toContain('away')
  wrapper.unmount()
})

test('test_RollStage_when_score_is_opened_from_the_room_then_measures_the_place_of_the_paper_again', async () => {
  // Arrange: browser geometry is external. Nothing inside the stage has a size while the room hides it.
  let hidden = true
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.instrument')) return new DOMRect(0, 700, 1000, 100)
    if (hidden) return new DOMRect()
    return this.matches('.bar') ? new DOMRect(0, 680, 1000, 20) : new DOMRect(60, 680, 880, 20)
  })
  const stage = document.createElement('div')
  stage.innerHTML = '<header data-score-controls></header><div data-layout-ready="true"></div>'
  const instrument = Object.assign(document.createElement('div'), { className: 'instrument' })
  const { wrapper, machine } = await mountStage(createStubPlayer({ stage, instrument }), { hidden: true })
  await flushPromises()
  const early = vi.mocked(machine.place).mock.calls.length

  // Act
  hidden = false
  await wrapper.setProps({ hidden: false })
  await flushPromises()

  // Assert
  expect(early).toBe(0)
  expect(machine.place).toHaveBeenLastCalledWith(expect.objectContaining({ line: 680, keys: { left: 60, width: 880 } }))
  wrapper.unmount()
  vi.restoreAllMocks()
})

test.each([{ narrow: false }, { narrow: true }])('test_RollStage_when_ribbon_is_pressed_then_goes_to_its_bar (narrow: $narrow)', async ({ narrow }) => {
  // Arrange: a phone has no room for the map that carries the ribbon elsewhere.
  vi.spyOn(window, 'matchMedia').mockImplementation(query => Object.assign(new EventTarget(), { matches: narrow && query.includes('max-width'), media: query }) as MediaQueryList)
  const { wrapper, player } = await mountStage(undefined, { ribbon: 3 })

  // Act
  const ribbon = wrapper.get('[data-test=map-ribbon]')
  await ribbon.trigger('click')

  // Assert
  expect(ribbon.text()).toBe('4')
  expect(player.locate).toHaveBeenCalledExactlyOnceWith(0.25)
  expect(wrapper.find('.map').exists()).toBe(!narrow)
  wrapper.unmount()
  vi.restoreAllMocks()
})

test('test_RollStage_when_sound_fails_then_says_why', async () => {
  // Act
  const { wrapper } = await mountStage(createStubPlayer({ error: 'preview' }))

  // Assert
  expect(wrapper.get('[role=alert]').text()).not.toBe('')
  wrapper.unmount()
})

test.each(['score', 'reference'] as const)('test_RollStage_when_dragging_during_%s_loading_then_moves_the_player_before_the_next_frame', async mode => {
  // Arrange
  const player = createStubPlayer({ mode, status: 'loading', position: buildPosition(1) })
  player.pause = vi.fn(() => { player.status = 'paused' })
  const stage = await mountStage(player)
  try {
    // Act
    await drag(stage, 200)

    // Assert
    expect(player.status).toBe('paused')
    expect(player.position.measureIndex).toBe(2)
    Object.assign(player, { status: 'idle', position: buildPosition() })
    await flushPromises()
    await stage.wrapper.get('.paper').trigger('pointerup', { pointerId: 1 })
    expect(player.play).not.toHaveBeenCalled()
    expect(await stage.frame()).toBe(0)
  } finally { stage.wrapper.unmount() }
})

test.each(['idle', 'loading', 'pointercancel'] as const)(
  'test_RollStage_when_drag_interrupted_by_%s_then_clears_preview_before_next_frame',
  async action => {
    // Arrange
    const stage = await mountStage(createStubPlayer({ status: 'playing' }))
    try {
      await drag(stage, 250)
      expect(readPassed(stage).at(-1)).toHaveLength(2)
      stub_touch.stop.mockClear()
      // Act
      if (action === 'pointercancel') await stage.wrapper.get('.paper').trigger('pointercancel', pointer(250))
      else stage.player.status = action
      await flushPromises()
      // Assert
      expect(readPassed(stage).at(-1)).toEqual([])
      expect(stub_touch.stop).toHaveBeenCalledTimes(1)
      expect(stage.player.play).not.toHaveBeenCalled()
    } finally { stage.wrapper.unmount() }
  },
)

test.each([
  { surface: '.paper', pointerType: 'touch', isPrimary: false },
  { surface: '.map', pointerType: 'touch', isPrimary: false },
  { surface: '.paper', pointerType: 'pen', isPrimary: true },
  { surface: '.map', pointerType: 'pen', isPrimary: true },
])(
  'test_RollStage_when_another_$pointerType_touches_$surface_then_only_the_first_finger_controls_the_drag',
  async ({ surface, pointerType, isPrimary }) => {
    // Arrange
    const stage = await mountStage(createStubPlayer({ status: 'playing', position: buildPosition(1) }))
    const { wrapper, player } = stage
    try {
      if (surface === '.map') await dragMap(stage, 6, 8)
      else await drag(stage, 100, 200)
      const area = wrapper.get(surface)
      const second = { ...pointer(300), pointerType, isPrimary, pointerId: 2, buttons: 1 }

      // Act
      await area.trigger('pointerdown', second)
      await area.trigger('pointermove', second)
      await area.trigger('pointerup', second)
      await area.trigger('pointercancel', second)

      // Assert
      expect(positionBeat(player.position)).toBeCloseTo(8)
      expect(player.play).not.toHaveBeenCalled()
      await area.trigger('pointerup', pointer(200))
      expect(vi.mocked(player.play).mock.calls).toEqual([[expect.closeTo(8 / 48)]])
    } finally { wrapper.unmount() }
  },
)
