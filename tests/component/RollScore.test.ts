// @vitest-environment nuxt
import { beforeEach, expect, test, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import type { Component } from 'vue'
import ArrangementGrid from '../../components/ArrangementGrid.vue'
import { useRollPlayhead } from '../../composables/useRollPlayhead'
import { createPerformance } from '../../shared/audio/performanceState'
import type { PlaybackPosition } from '../../shared/audio/playbackSchedule'
import { readHoles, type Hole } from '../../shared/roll/rollNotes'
import type { RollPlayer } from '../../shared/roll/rollPlayer'
import type { ScoreSystem } from '../../shared/ui/scoreSystems'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

const mock_usePianoPlayback = vi.hoisted(() => vi.fn())
mockNuxtImport('usePianoPlayback', () => mock_usePianoPlayback)

const BARS = 12
function buildPosition(measureIndex = 0, measureProgress = 0): PlaybackPosition {
  const progress = (measureIndex + measureProgress) / BARS
  return { elapsedSeconds: progress * 24, totalDurationSeconds: 24, progress, measureIndex, measureProgress, beat: 1, activeEventIds: [] }
}

function createStubPlayback() {
  const status = ref('idle')
  const position = ref(buildPosition())
  return {
    status, position, awaitingStart: ref(false), mode: ref('score'), error: ref(''),
    previewPitch: vi.fn(), togglePlayback: vi.fn(), seekPlayback: vi.fn(), changePlaybackTempo: vi.fn(), setPlaybackMode: vi.fn(),
    pausePlayback: vi.fn(() => { status.value = 'paused' }),
    stopPlayback: vi.fn(() => { status.value = 'idle'; position.value = buildPosition() }),
    locatePlayback: vi.fn(async (_version: unknown, _bpm: number, progress: number) => {
      const bars = progress * BARS
      position.value = buildPosition(Math.floor(bars), bars % 1)
      if (!['playing', 'loading'].includes(status.value)) status.value = 'paused'
    }),
  }
}
/** Some behaviour depends on the player itself, and not only on its state. */
async function useRealPlayer(): Promise<void> {
  const { usePianoPlayback } = await vi.importActual<typeof import('../../composables/usePianoPlayback')>('../../composables/usePianoPlayback')
  mock_usePianoPlayback.mockImplementation(usePianoPlayback)
}
let playback: ReturnType<typeof createStubPlayback>
beforeEach(() => {
  localStorage.clear()
  playback = createStubPlayback()
  mock_usePianoPlayback.mockReturnValue(playback)
})

const stub_score = {
  data: () => ({ selectedNote: null }),
  name: 'PianoScore', props: ['version', 'exact', 'sounding','practiceTempo', 'ribbon', 'picked', 'editingLyrics'],
  emits: ['seekMeasure', 'pickNote', 'openRibbon', 'moveRibbon', 'previewPitch'], template: '<div class="score-sheet" />',
}

async function mountScore(props: Record<string, unknown> = {}, stubs: Record<string, Component | true> = { PianoScore: stub_score }): Promise<VueWrapper> {
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { data: buildAudioScoreFixture(), saveScore: vi.fn(), studio: true, ...props }, global: { stubs },
  })
  await flushPromises()
  return wrapper as unknown as VueWrapper
}
/** A stub lists its props by name only, so their types are not known here. */
type StubWrapper = VueWrapper<{ $props: Record<string, unknown> }>
function scoreOf(wrapper: VueWrapper): StubWrapper {
  return wrapper.getComponent({ name: 'PianoScore' }) as unknown as StubWrapper
}
async function fromScore(wrapper: VueWrapper, event: string, ...values: unknown[]): Promise<void> {
  scoreOf(wrapper).vm.$emit(event, ...values)
  await flushPromises()
}
function readMarks(wrapper: VueWrapper, state: string): string[] {
  return wrapper.findAll(`[data-state=${state}]`).map(key => key.attributes('data-midi')!)
}
function playerOf(wrapper: VueWrapper): RollPlayer {
  return wrapper.vm.$.exposed!.player
}

const C3 = '48'
const C4 = '60'

test('test_RollScore_when_reopened_then_returns_to_its_beat_without_playing', async () => {
  // Act
  const wrapper = await mountScore({ resumeBeat: 12 })

  // Assert
  expect(playback.locatePlayback).toHaveBeenCalledExactlyOnceWith(expect.anything(), 120, 0.25)
  expect(playback.togglePlayback).not.toHaveBeenCalled()
  expect(playback.seekPlayback).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollScore_when_song_has_not_started_then_shows_only_where_to_put_the_hands', async () => {
  // Act
  const wrapper = await mountScore()

  // Assert
  expect(readMarks(wrapper, 'next')).toEqual([C3, C4])
  expect(readMarks(wrapper, 'down')).toEqual([])
  wrapper.unmount()
})

/** What the keys, the staves and the room are given. */
function readPerformance(wrapper: VueWrapper) {
  return {
    down: readMarks(wrapper, 'down'), next: readMarks(wrapper, 'next'),
    heads: (scoreOf(wrapper).props('sounding') as Hole[] | undefined)?.map(hole => hole.id), beat: playerOf(wrapper).performance?.beat,
  }
}
async function playAt(wrapper: VueWrapper, status: string, ...place: Parameters<typeof buildPosition>) {
  playback.status.value = status
  playback.position.value = buildPosition(...place)
  await flushPromises()
  return readPerformance(wrapper)
}

test.each(['score', 'reference'])('test_RollScore_when_%s_plays_then_keys_and_noteheads_follow_the_written_score', async mode => {
  // Arrange
  const wrapper = await mountScore()
  playback.mode.value = mode

  // Act: the same keys are struck again at beat 8, so they come up just before it.
  const playing = await playAt(wrapper, 'playing', 1, 0.25)
  const released = await playAt(wrapper, 'playing', 1, 0.98)
  const paused = await playAt(wrapper, 'paused', 2, 0.25)

  // Assert
  expect(playing).toEqual({ down: [C3, C4], next: [], heads: ['bass:C3:4', 'treble:C4:4'], beat: 5 })
  expect(released).toMatchObject({ down: [], next: [C3, C4], heads: ['bass:C3:4', 'treble:C4:4'] })
  expect(paused).toMatchObject({ down: [C3, C4], heads: ['bass:C3:8', 'treble:C4:8'], beat: 9 })
  wrapper.unmount()
})

test('test_RollScore_when_sound_loads_then_shows_everything_at_the_beat_it_will_start_from', async () => {
  // Arrange
  const wrapper = await mountScore()

  // Act
  const opening = await playAt(wrapper, 'loading', 0)
  await playAt(wrapper, 'playing', 0, 0.25)
  const jumping = await playAt(wrapper, 'loading', 3)

  // Assert
  expect(opening).toEqual({ down: [C3, C4], next: [], heads: ['bass:C3:0', 'treble:C4:0'], beat: 0 })
  expect(jumping).toEqual({ down: [C3, C4], next: [], heads: ['bass:C3:12', 'treble:C4:12'], beat: 12 })
  wrapper.unmount()
})

test('test_RollScore_when_stopped_then_releases_keys_and_noteheads', async () => {
  // Arrange
  const wrapper = await mountScore()
  await playAt(wrapper, 'playing', 1, 0.25)

  // Act
  playerOf(wrapper).stop()
  await flushPromises()

  // Assert
  expect(readPerformance(wrapper)).toEqual({ down: [], next: [C3, C4], heads: undefined, beat: undefined })
  wrapper.unmount()
})

test('test_RollScore_when_paper_is_moved_by_hand_then_score_and_keys_are_at_the_same_beat', async () => {
  // Arrange
  const wrapper = await mountScore()
  const { scroll, showPassed } = playerOf(wrapper)

  // Act
  showPassed([{ id: 'treble:E4:2', midi: 64, staff: 'treble', start: 2, end: 2.25 }])
  scroll(5 / 48)
  await flushPromises()
  const moving = readPerformance(wrapper)
  showPassed([])
  await flushPromises()

  // Assert: a passed key is down for a moment, but its notehead is not lit.
  expect(moving).toEqual({ down: [C3, C4, '64'], next: [], heads: ['bass:C3:4', 'treble:C4:4'], beat: 5 })
  expect(readPerformance(wrapper)).toEqual({ ...moving, down: [C3, C4] })
  wrapper.unmount()
})

test('test_RollScore_when_paper_moves_within_a_bar_then_remembers_only_where_it_comes_to_rest', async () => {
  // Arrange
  const wrapper = await mountScore()
  await playAt(wrapper, 'paused', 1)
  const before = wrapper.emitted('rest')!.length
  const remembered = () => wrapper.emitted('rest')!.slice(before)

  // Act
  for (const beat of [5, 5.5, 6]) {
    playerOf(wrapper).scroll(beat / 48)
    await flushPromises()
  }
  const moving = remembered()
  await vi.waitFor(() => expect(remembered()).toHaveLength(1))

  // Assert
  expect(moving).toEqual([])
  expect(remembered()).toEqual([[6]])
  wrapper.unmount()
})

/** Browser geometry is external, so the drawn row is written by hand: two noteheads for each of two bars. */
function buildRow(): HTMLElement {
  const row = document.createElement('div')
  row.innerHTML = `<div class="score-system"><svg width="400">${'<g class="vf-stave"></g>'.repeat(4)}
    ${[60, 60, 240, 240].map(x => `<g class="vf-notehead"><text x="${x}" y="50"></text></g>`).join('')}</svg></div>`
  row.querySelectorAll<SVGGElement>('.vf-stave').forEach((stave, i) => { stave.getBBox = () => new DOMRect(i < 2 ? 0 : 200, 0, 200, 40) })
  return row
}

test('test_useRollPlayhead_when_notes_sound_then_colours_their_noteheads_until_they_stop', async () => {
  // Arrange
  const measures = buildAudioScoreFixture().version.measures.slice(0, 2)
  const row = buildRow()
  const version = { measures }
  const props = reactive<Parameters<typeof useRollPlayhead>[0]>({ exact: true, version, holes: readHoles(version), playbackPosition: buildPosition(1, 0.25) })
  const scope = await mountSuspended(defineComponent({ setup: () => {
    useRollPlayhead(props, ref([{ startMeasureIndex: 0, measures }] as unknown as ScoreSystem[]), () => row, ref())
    return () => h('div')
  } }))
  const read = async (change: Partial<typeof props>) => {
    Object.assign(props, change)
    await flushPromises()
    return [...row.querySelectorAll<SVGTextElement>('text')].map(head => head.dataset.hand ?? '')
  }
  const { sounding } = createPerformance({ measures })(5)

  // Act
  const playing = await read({ sounding })
  const picked = await read({ picked: 'treble:C4:0' })
  const stopped = await read({ picked: undefined, sounding: undefined })

  // Assert
  expect(playing).toEqual(['', '', 'treble', 'bass'])
  expect(picked).toEqual(['treble', '', '', ''])
  expect(stopped).toEqual(['', '', '', ''])
  scope.unmount()
})

test('test_RollScore_when_handle_moves_then_keeps_playing_or_pausing_as_it_was', async () => {
  // Arrange
  const wrapper = await mountScore()

  // Act
  await fromScore(wrapper, 'seekMeasure', 3, 0.5)
  await playerOf(wrapper).seekMeasure(6)

  // Assert
  expect(playback.locatePlayback.mock.calls.map(call => call[2])).toEqual([3.5 / BARS, 6 / BARS])
  expect(playback.seekPlayback).not.toHaveBeenCalled()
  expect(wrapper.emitted('rest')?.at(-1)).toEqual([24])
  wrapper.unmount()
})

test('test_RollScore_when_note_is_picked_while_playing_then_pauses_and_shows_only_its_key', async () => {
  // Arrange
  const wrapper = await mountScore()
  playback.status.value = 'playing'
  playback.position.value = buildPosition(1)

  // Act
  await fromScore(wrapper, 'pickNote', { id: 'treble:C4:8', midi: 60, staff: 'treble', start: 8, end: 12 })

  // Assert
  expect(playback.pausePlayback).toHaveBeenCalledOnce()
  expect(playback.previewPitch).toHaveBeenCalledExactlyOnceWith('C4')
  expect(playback.locatePlayback).not.toHaveBeenCalled()
  expect(wrapper.findAll('[data-state]').map(key => key.attributes('data-state'))).toEqual(['held'])
  expect(scoreOf(wrapper).props('picked')).toBe('treble:C4:8')
  wrapper.unmount()
})

test.each([
  { condition: 'placed_elsewhere', act: (wrapper: VueWrapper) => fromScore(wrapper, 'seekMeasure', 2, 0.25),
    shown: { down: [C3, C4], next: [], heads: ['bass:C3:8', 'treble:C4:8'], beat: 9 } },
  { condition: 'played', act: () => { playback.status.value = 'playing' },
    shown: { down: [C3, C4], next: [], heads: ['bass:C3:4', 'treble:C4:4'], beat: 5 } },
  { condition: 'stopped', act: (wrapper: VueWrapper) => wrapper.get('[data-score-controls] .playback-controls .stop').trigger('click'),
    shown: { down: [], next: [C3, C4], heads: undefined, beat: undefined } },
])('test_RollScore_when_music_is_commanded_after_picking_a_note_then_shows_the_music_again ($condition)', async ({ act, shown }) => {
  // Arrange
  const wrapper = await mountScore()
  await playAt(wrapper, 'paused', 1, 0.25)
  await fromScore(wrapper, 'pickNote', { id: 'treble:C4:16', midi: 60, staff: 'treble', start: 16, end: 20 })
  const held = readMarks(wrapper, 'held')

  // Act
  await act(wrapper)
  await flushPromises()

  // Assert
  expect(held).toEqual([C4])
  expect(readPerformance(wrapper)).toEqual(shown)
  expect(scoreOf(wrapper).props('picked')).toBeUndefined()
  wrapper.unmount()
})

test('test_RollScore_when_placed_on_any_barline_of_a_long_song_then_keys_and_mark_are_in_that_bar', async () => {
  // Arrange: in 49 bars, some barlines come out a rounding error early.
  await useRealPlayer()
  const data = buildAudioScoreFixture()
  data.version.measures = Array.from({ length: 49 }, (_, index) => ({ ...data.version.measures[0]!, index: index + 1 }))
  const wrapper = await mountScore({ data })
  const bars = data.version.measures.map((_, bar) => bar)

  // Act
  const keys: (number | undefined)[] = []
  for (const bar of bars) {
    await playerOf(wrapper).seekMeasure(bar)
    await flushPromises()
    await wrapper.get('[data-test=mark]').trigger('click')
    keys.push(playerOf(wrapper).performance?.measureIndex)
  }

  // Assert
  expect({ keys, marks: wrapper.emitted('update:ribbon')?.flat() }).toEqual({ keys: bars, marks: bars })
  wrapper.unmount()
})

test('test_RollScore_when_song_ends_then_waits_at_the_first_bar', async () => {
  // Arrange
  await useRealPlayer()
  const stub_recording = Object.assign(new EventTarget(), { readyState: 1, duration: 60, currentTime: 0, play: async () => {}, pause: () => {} })
  vi.stubGlobal('Audio', class { constructor() { return stub_recording } })
  const wrapper = await mountScore()
  const player = playerOf(wrapper)
  try {
    await player.setMode('reference')
    await player.locate(11 / 12)
    await player.playPause()
    await flushPromises()
    const playing = readPerformance(wrapper)

    // Act
    stub_recording.dispatchEvent(new Event('ended'))
    await flushPromises()

    // Assert
    expect(playing).toMatchObject({ down: [C3, C4], beat: 44 })
    expect(readPerformance(wrapper)).toEqual({ down: [], next: [C3, C4], heads: undefined, beat: undefined })
    expect(wrapper.emitted('rest')?.at(-1)).toEqual([0])
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})

test('test_RollScore_when_ribbon_is_set_moved_and_removed_then_reports_its_bar', async () => {
  // Arrange
  const wrapper = await mountScore()
  playback.position.value = buildPosition(2)
  await flushPromises()

  // Act
  await wrapper.get('[data-test=mark]').trigger('click')
  await wrapper.setProps({ ribbon: 2 })
  const marked = wrapper.get('[data-test=mark]').attributes('aria-pressed')
  await fromScore(wrapper, 'moveRibbon', 5)
  await wrapper.get('[data-test=mark]').trigger('click')

  // Assert
  expect(marked).toBe('true')
  expect(wrapper.emitted('update:ribbon')).toEqual([[2], [5], [undefined]])
  wrapper.unmount()
})

test('test_RollScore_when_reading_then_keeps_music_keys_and_playback', async () => {
  // Arrange
  const wrapper = await mountScore()
  playback.status.value = 'playing'

  // Act
  await wrapper.get('[aria-label="Reading mode"]').trigger('click')
  await flushPromises()

  // Assert
  expect(playback.togglePlayback).not.toHaveBeenCalled()
  expect(playback.pausePlayback).not.toHaveBeenCalled()
  expect(wrapper.find('[data-score-controls]').exists()).toBe(false)
  expect(wrapper.find('.instrument .keys').exists()).toBe(true)
  expect(wrapper.get('.instrument .play').attributes('aria-label')).toBe('Pause')
  wrapper.unmount()
})

const stub_pages = {
  ...stub_score, props: [...stub_score.props, 'paged'],
  template: '<div class="score-sheet"><div v-for="n in 6" :key="n" class="system-row" :data-last-bar="n * 2" /></div>',
}
/** Browser geometry is external to the component: two rows to a page. */
function placeRows(wrapper: VueWrapper): Element {
  const stage = wrapper.get('.score-stage').element
  const rows = wrapper.findAll('.system-row')
  Object.defineProperties(stage, { clientWidth: { value: 600 }, clientHeight: { value: 700 } })
  Object.defineProperties(wrapper.get('.score-sheet').element, { offsetWidth: { value: 600 }, offsetHeight: { value: rows.length * 350 } })
  rows.forEach(({ element }, row) => {
    Object.defineProperties(element, { offsetTop: { value: row * 350 }, offsetHeight: { value: 300 } })
  })
  return stage
}
/** Six rows of two bars. */
async function mountPages(status = 'paused') {
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { data: buildAudioScoreFixture(), saveScore: vi.fn(), studio: true }, global: { stubs: { PianoScore: stub_pages } }, attachTo: document.body,
  }) as unknown as VueWrapper
  const stage = placeRows(wrapper)
  playback.status.value = status
  const press = async (code: string) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code }))
    await flushPromises()
  }
  const moveTo = async (bar: number) => {
    playback.position.value = buildPosition(bar)
    await flushPromises()
  }
  return { wrapper, stage, press, moveTo, page: () => wrapper.get('.reading-page').text() }
}

test('test_RollScore_when_play_is_focused_then_page_keys_still_turn_but_space_stays_on_play', async () => {
  // Arrange
  const { wrapper, press, page } = await mountPages()
  await press('KeyF')
  const play = wrapper.get('.instrument .play')
  const send = (code: string) => play.element.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }))
  // Act & Assert
  expect(send('Space')).toBe(true)
  expect(send('PageDown')).toBe(false)
  await vi.waitFor(() => expect(page()).toBe('2 / 3'))
  expect(send('PageUp')).toBe(false)
  await vi.waitFor(() => expect(page()).toBe('1 / 3'))
  wrapper.unmount()
})

test.each(['playing', 'paused'])('test_RollScore_when_music_moves_while_reading_then_shows_its_page (%s)', async status => {
  // Arrange
  const { wrapper, press, moveTo, page } = await mountPages(status)
  await press('KeyF')
  const pages = [page()]

  // Act
  for (const bar of [3, 4, 10, 1]) {
    await moveTo(bar)
    pages.push(page())
  }

  // Assert
  expect(pages).toEqual(['1 / 3', '1 / 3', '2 / 3', '3 / 3', '1 / 3'])
  expect(scoreOf(wrapper).props('paged')).toBe(true)
  wrapper.unmount()
})

test.each([
  { status: 'playing', opens: '3 / 3' },
  // Nothing moves, so the page the reader was looking at stays.
  { status: 'paused', opens: '1 / 3' },
])('test_RollScore_when_reading_starts_then_opens_at_the_music_only_while_it_plays ($status)', async ({ status, opens }) => {
  // Arrange
  const { wrapper, press, moveTo, page } = await mountPages(status)
  await moveTo(10)

  // Act
  await press('KeyF')

  // Assert
  expect(page()).toBe(opens)
  wrapper.unmount()
})

const someNote: Hole = { id: 'treble:C4:16', midi: 60, staff: 'treble', start: 16, end: 17 }
test.each([
  { condition: 'placed_in_the_same_bar', act: (wrapper: VueWrapper) => wrapper.get('.instrument .overall-progress').trigger('change'), shows: '1 / 3' },
  { condition: 'played', act: () => { playback.status.value = 'playing' }, shows: '1 / 3' },
  { condition: 'note_picked', act: (wrapper: VueWrapper) => scoreOf(wrapper).vm.$emit('pickNote', someNote), shows: '2 / 3' },
])('test_RollScore_when_page_was_turned_by_hand_then_returns_only_to_follow_the_music ($condition)', async ({ act, shows }) => {
  // Arrange
  const { wrapper, press, page } = await mountPages()
  await press('KeyF')
  await press('ArrowRight')
  await vi.waitFor(() => expect(page()).toBe('2 / 3'))

  // Act
  act(wrapper)
  await flushPromises()

  // Assert
  expect(page()).toBe(shows)
  wrapper.unmount()
})

test('test_RollScore_when_tempo_changes_while_playing_then_a_page_turned_by_hand_stays', async () => {
  // Arrange: the player loads for a moment before it goes on at the new tempo.
  const { wrapper, press, page } = await mountPages('playing')
  playback.changePlaybackTempo.mockImplementation(async () => {
    playback.status.value = 'loading'
    await nextTick()
    playback.status.value = 'playing'
  })
  await press('KeyF')
  await press('ArrowRight')
  await vi.waitFor(() => expect(page()).toBe('2 / 3'))

  // Act
  playerOf(wrapper).setTempo(80)
  await flushPromises()

  // Assert
  expect(playback.changePlaybackTempo).toHaveBeenCalledOnce()
  expect(playback.status.value).toBe('playing')
  expect(page()).toBe('2 / 3')
  wrapper.unmount()
})

test('test_RollScore_when_reading_ends_then_scrolls_to_the_row_being_played', async () => {
  // Arrange
  const { wrapper, stage, press, moveTo } = await mountPages('playing')
  await press('KeyF')
  await moveTo(10)
  vi.spyOn(wrapper.findAll('.system-row')[5]!.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 900, 600, 300))

  // Act
  await press('Escape')

  // Assert: twelve pixels of room stay above the row.
  expect(stage.scrollTop).toBe(888)
  expect(scoreOf(wrapper).props('paged')).toBe(false)
  wrapper.unmount()
})

test('test_RollScore_when_practice_tempo_changes_then_staves_and_reading_mark_only_the_current_one', async () => {
  // Arrange: the real staves, because the number on the paper is what counts.
  const wrapper = await mountScore({}, { PianoScoreSystem: true })
  const player = playerOf(wrapper)
  const setTempo = async (bpm: number) => {
    player.setTempo(bpm)
    await flushPromises()
    return wrapper.get('.score-marking').text()
  }

  // Act
  const staves = await setTempo(72.4)
  await wrapper.get('[aria-label="Reading mode"]').trigger('click')
  const reading = [wrapper.get('.score-marking').text(), await setTempo(80), await setTempo(player.sourceBpm)]

  // Assert
  expect(staves).toBe('♩ = 72')
  expect(reading).toEqual(['♩ = 72', '♩ = 80', '♩ = 120'])
  expect(player.sourceBpm).toBe(120)
  expect(wrapper.emitted('draftChange')).toBeUndefined()
  wrapper.unmount()
})

test('test_RollScore_when_tempo_changes_while_reading_then_the_pages_beside_follow_without_turning', async () => {
  // Arrange: the real staves on two pages. The pages beside the open one are copies.
  const wrapper = await mountScore({}, { PianoScoreSystem: true })
  placeRows(wrapper)
  await wrapper.get('[aria-label="Reading mode"]').trigger('click')
  await flushPromises()
  const page = () => wrapper.get('.reading-page').text()
  const setTempo = async (bpm: number) => {
    playerOf(wrapper).setTempo(bpm)
    await flushPromises()
    return { page: page(), beside: wrapper.findAll('[data-reading-neighbor] .score-marking').map(mark => mark.text()) }
  }

  // Act: once while a page is still sliding over, and once when it has come to rest.
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
  await flushPromises()
  const sliding = await setTempo(80)
  await vi.waitFor(() => expect(page()).toBe('2 / 2'))
  const resting = await setTempo(90)

  // Assert
  expect(sliding).toEqual({ page: '1 / 2', beside: ['♩ = 80', '♩ = 80'] })
  expect(resting).toEqual({ page: '2 / 2', beside: ['♩ = 90', '♩ = 90'] })
  wrapper.unmount()
})

test('test_RollScore_when_room_key_is_pressed_during_loading_then_pauses_before_preview', async () => {
  // Arrange
  const wrapper = await mountScore()
  try {
    playback.status.value = 'loading'
    // Act
    await playerOf(wrapper).preview('C4')
    // Assert
    expect(playback.pausePlayback).toHaveBeenCalledBefore(playback.previewPitch)
    expect(playback.previewPitch).toHaveBeenCalledExactlyOnceWith('C4')
  } finally { wrapper.unmount() }
})

test.each(['locate', 'stop', 'pause_after_play'] as const)(
  'test_RollScore_when_edit_selection_remains_after_%s_then_the_keys_follow_only_the_player',
  async action => {
    // Arrange
    const wrapper = await mountScore()
    try {
      const player = playerOf(wrapper)
      player.beginEdit()
      await playAt(wrapper, 'paused', 1, .25)
      const score = scoreOf(wrapper)
      await score.setData({ selectedNote: { pitch: 'E4', staff: 'treble', start: 5, duration: 1 } })
      await flushPromises()
      expect(readMarks(wrapper, 'held')).toEqual(['64'])

      // Act
      if (action === 'locate') await player.locate(2.25 / BARS)
      if (action === 'stop') player.stop()
      if (action === 'pause_after_play') {
        await playAt(wrapper, 'playing', 2, .25)
        player.pause()
      }
      await flushPromises()

      // Assert
      expect(readMarks(wrapper, 'held')).toEqual([])
      expect(readMarks(wrapper, 'down')).toEqual(action === 'stop' ? [] : [C3, C4])
    } finally { wrapper.unmount() }
  },
)

test('test_RollScore_when_auditioning_the_same_selection_after_play_then_pauses_and_shows_that_key_again', async () => {
  // Arrange
  const wrapper = await mountScore()
  try {
    const player = playerOf(wrapper)
    player.beginEdit()
    const score = scoreOf(wrapper)
    await score.setData({ selectedNote: { pitch: 'E4', staff: 'treble', start: 5, duration: 1 } })
    await flushPromises()
    await playAt(wrapper, 'playing', 2, .25)
    expect(readMarks(wrapper, 'held')).toEqual([])

    // Act
    score.vm.$emit('previewPitch', 'E4')
    await flushPromises()

    // Assert
    expect(player.status).toBe('paused')
    expect(readMarks(wrapper, 'held')).toEqual(['64'])
    expect(playback.previewPitch).toHaveBeenCalledWith('E4')
  } finally { wrapper.unmount() }
})
