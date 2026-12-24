// @vitest-environment nuxt
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
// The fixture replaces the score store, so it loads before the component.
import { mock_fetch, store, storeScore, trackJob } from '../fixtures/audioWorkspace'
import RollStudio from '../../components/RollStudio.vue'
import { buildAudioScoreFixture, completedJob, readPianoFlac } from '../fixtures/audioScore'
import { exportScoreFile } from '../../shared/score-library/scoreFile'
import type { RollPlayer } from '../../shared/roll/rollPlayer'
import type { Places } from '../../shared/roll/rollPlaces'

// This environment has no WebGL. The page then works without the 3D roll.
vi.mock('../../shared/roll/rollScene', async original => ({
  ...await original<object>(), createRollScene: () => { throw new Error('No WebGL') },
}))
beforeEach(() => { storePlaces({}) })
afterEach(() => { vi.useRealTimers() })

const PLACES_KEY = 'studio-places'
function storePlaces(places: Partial<Places>): void {
  localStorage.setItem(PLACES_KEY, JSON.stringify(places))
}
function storedPlaces(): Places {
  return JSON.parse(localStorage.getItem(PLACES_KEY)!)
}

/** Stands in for the score and its player, which have their own tests. */
const stub_grid = {
  name: 'ArrangementGrid',
  props: ['data', 'saveScore', 'scoreDraft', 'transposeOffset', 'covered', 'resumeBeat', 'ribbon', 'volume'],
  emits: ['draftChange', 'transpose', 'edit', 'rest', 'update:ribbon'],
  setup(props: Record<string, any>, { expose }: { expose: (exposed: Record<string, unknown>) => void }) {
    const player = reactive({
      version: props.data.version, title: props.data.title, position: { measureIndex: 0, measureProgress: 0 }, status: 'paused', mode: 'score', error: '',
      editing: false, bpm: 90, setTempo: vi.fn(), stage: null, pause: vi.fn(), stop: vi.fn(), locate: vi.fn(),
      playPause: vi.fn(async () => { player.status = 'playing' }), beginEdit: vi.fn(() => { player.editing = true }),
    })
    expose(reactive({ player, selecting: false, reading: false, turnPage: vi.fn() }))
    return {}
  },
  template: '<div class="grid-stub">{{ data.title }}</div>',
}
const stub_room = {
  name: 'StudioRoom', data: () => ({ orbit: false, play: vi.fn(), move: vi.fn(() => true) }), props: ['visible', 'id', 'title', 'books', 'ribbon', 'status'],
  emits: ['play', 'stop', 'open', 'select', 'arrange', 'shelf', 'add', 'seekMeasure'],
  template: '<section class="room-stub" tabindex="-1"><button @click="$emit(\'add\')" /></section>',
}

async function mountStudio(): Promise<VueWrapper> {
  const wrapper = await mountSuspended(RollStudio, {
    global: { stubs: { ArrangementGrid: stub_grid, StudioRoom: stub_room, RollStage: true, RollStrip: true, RollSound: true } },
  })
  await flushPromises()
  return wrapper
}

/** A stub lists its props by name only, so their types are not known here. */
type StubWrapper = VueWrapper<{ $props: Record<string, unknown> }>
function roomOf(wrapper: VueWrapper): StubWrapper {
  return wrapper.getComponent({ name: 'StudioRoom' }) as unknown as StubWrapper
}
function gridOf(wrapper: VueWrapper): StubWrapper {
  return wrapper.getComponent({ name: 'ArrangementGrid' }) as unknown as StubWrapper
}
function playerOf(wrapper: VueWrapper): RollPlayer {
  return gridOf(wrapper).vm.$.exposed!.player
}
async function fromRoom(wrapper: VueWrapper, event: string, ...values: unknown[]): Promise<void> {
  roomOf(wrapper).vm.$emit(event, ...values)
  await flushPromises()
}
function isInRoom(wrapper: VueWrapper): boolean {
  return !wrapper.find('.desk').exists() || wrapper.get('.desk').classes().includes('away')
}
function songOnStand(wrapper: VueWrapper): string | undefined {
  const grid = wrapper.find('.grid-stub')
  return grid.exists() ? grid.text() : undefined
}
function listedSongs(wrapper: VueWrapper): string[] {
  return wrapper.findAll('[data-test=song] .title').map(title => title.text())
}
async function pressOnShelf(wrapper: VueWrapper, title: string, target: string): Promise<void> {
  const row = wrapper.findAll('[data-test=song]').find(song => song.get('.title').text() === title)
  await row!.get(target).trigger('click')
  await flushPromises()
}
async function press(wrapper: VueWrapper, selector: string): Promise<void> {
  await wrapper.get(selector).trigger('click')
  await flushPromises()
}
async function drop(wrapper: VueWrapper, file: File): Promise<void> {
  await wrapper.get('main').trigger('drop', { dataTransfer: { files: [file], types: ['Files'] } })
  await flushPromises()
}

test('test_RollStudio_when_returning_then_stands_the_last_opened_book_in_a_quiet_room', async () => {
  // Arrange
  await storeScore('楓', '楓')
  await storeScore('安靜', '安靜')
  storePlaces({ current: '楓', slots: ['安靜', null, null], beats: { 楓: 88 }, ribbons: { 楓: 22 } })

  // Act
  const wrapper = await mountStudio()

  // Assert
  expect(isInRoom(wrapper)).toBe(true)
  expect(songOnStand(wrapper)).toBe('楓')
  expect(roomOf(wrapper).props()).toMatchObject({ visible: true, id: '楓', ribbon: 22 })
  expect((roomOf(wrapper).props('books') as ({ id: string } | null)[]).map(book => book?.id)).toEqual(['安靜', undefined, undefined])
  expect(gridOf(wrapper).props('resumeBeat')).toBeUndefined()
  expect(playerOf(wrapper).playPause).not.toHaveBeenCalled()
  expect(window.location.search).toBe('')
  wrapper.unmount()
})

test('test_RollStudio_when_last_book_was_deleted_then_leaves_the_stand_empty', async () => {
  // Arrange
  await storeScore('安靜', '安靜')
  storePlaces({ current: 'gone' })

  // Act
  const wrapper = await mountStudio()

  // Assert
  expect(songOnStand(wrapper)).toBeUndefined()
  expect(roomOf(wrapper).props('id')).toBeUndefined()
  wrapper.unmount()
})

/** Answers every example with the same small score. */
async function serveExamples(): Promise<() => Promise<Blob>> {
  await storeScore('sample', 'Sample')
  const { document, source } = (await store.get('sample'))!
  await store.remove('sample')
  const audio = new Blob([new Uint8Array(readPianoFlac())])
  vi.stubGlobal('OfflineAudioContext', class { async decodeAudioData() { return { duration: 28 } } })
  return async () => exportScoreFile({ source, document, audio })
}

test.each([0, 1])('test_RollStudio_when_first_visit_is_cut_short_after_%i_examples_then_the_next_one_brings_the_rest', async loaded => {
  // Arrange
  localStorage.removeItem(PLACES_KEY)
  const answer = await serveExamples()
  let answered = 0
  mock_fetch.mockImplementation(() => answered++ < loaded ? answer() : new Promise(() => {}))
  const first = await mountStudio()
  await vi.waitFor(() => expect(mock_fetch.mock.calls.length).toBeGreaterThan(loaded))
  first.unmount()

  // Act
  mock_fetch.mockImplementation(answer)
  const wrapper = await mountStudio()

  // Assert
  await vi.waitFor(() => expect(listedSongs(wrapper)).toHaveLength(3))
  expect(songOnStand(wrapper)).toBeDefined()
  expect(storedPlaces()).toMatchObject({ current: 'example-gymnopedie', slots: ['example-greensleeves', 'example-unify', null] })
  wrapper.unmount()
})

test.each([
  { condition: 'in_the_room', open: async () => {}, search: '' },
  { condition: 'on_the_score', open: (wrapper: VueWrapper) => fromRoom(wrapper, 'open', 'read'), search: '?score=example-gymnopedie' },
])('test_RollStudio_when_other_examples_are_still_loading_then_address_names_the_song_only_on_its_score ($condition)', async ({ open, search }) => {
  // Arrange
  localStorage.removeItem(PLACES_KEY)
  const answer = await serveExamples()
  mock_fetch.mockImplementationOnce(answer).mockImplementation(() => new Promise(() => {}))
  const wrapper = await mountStudio()
  await vi.waitFor(() => expect(songOnStand(wrapper)).toBeDefined())

  // Act
  await open(wrapper)

  // Assert
  await vi.waitFor(() => expect(mock_fetch).toHaveBeenCalledTimes(3))
  expect(listedSongs(wrapper)).toHaveLength(1)
  expect(window.location.search).toBe(search)
  wrapper.unmount()
})

test('test_RollStudio_when_examples_were_taken_away_then_does_not_bring_them_back', async () => {
  // Arrange
  await storeScore('example-gymnopedie', 'Gymnopédie')
  storePlaces({ current: 'example-gymnopedie' })

  // Act
  const wrapper = await mountStudio()

  // Assert
  expect(mock_fetch).not.toHaveBeenCalled()
  expect(listedSongs(wrapper)).toHaveLength(1)
  wrapper.unmount()
})

test('test_RollStudio_when_first_visited_then_sets_out_three_examples', async () => {
  // Arrange
  localStorage.removeItem(PLACES_KEY)
  mock_fetch.mockImplementation(await serveExamples())

  // Act
  const wrapper = await mountStudio()
  await vi.waitFor(() => expect(listedSongs(wrapper)).toHaveLength(3))

  // Assert
  expect(storedPlaces().current).toBe('example-gymnopedie')
  expect(storedPlaces().slots).toEqual(['example-greensleeves', 'example-unify', null])
  expect(mock_fetch).toHaveBeenCalledTimes(3)
  wrapper.unmount()
})

test('test_RollStudio_when_link_names_a_song_then_opens_its_score', async () => {
  // Arrange
  await storeScore('楓', '楓')
  await storeScore('安靜', '安靜')
  storePlaces({ current: '楓' })
  window.history.replaceState(null, '', '/?score=' + encodeURIComponent('安靜'))

  // Act
  const wrapper = await mountStudio()

  // Assert
  expect(isInRoom(wrapper)).toBe(false)
  expect(songOnStand(wrapper)).toBe('安靜')
  expect(storedPlaces().current).toBe('安靜')
  wrapper.unmount()
})

test('test_RollStudio_when_moving_between_views_then_keeps_the_same_player', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  const player = playerOf(wrapper)

  // Act
  await fromRoom(wrapper, 'play')
  await fromRoom(wrapper, 'open', 'read')
  const inScore = { room: isInRoom(wrapper), covered: gridOf(wrapper).props('covered'), search: window.location.search }
  await press(wrapper, '[data-test=to-roll]')
  const onRoll = gridOf(wrapper).props('covered')
  await press(wrapper, '[data-test=to-room]')

  // Assert
  expect(inScore).toEqual({ room: false, covered: false, search: '?score=' + encodeURIComponent('楓') })
  expect(onRoll).toBe(true)
  expect(isInRoom(wrapper)).toBe(true)
  expect(playerOf(wrapper)).toBe(player)
  expect(player.status).toBe('playing')
  expect(player.pause).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStudio_when_another_book_is_put_on_the_stand_then_stops_the_old_song_and_waits', async () => {
  // Arrange
  await storeScore('楓', '楓')
  await storeScore('安靜', '安靜')
  storePlaces({ current: '楓', slots: ['安靜', null, null] })
  const wrapper = await mountStudio()
  const old = playerOf(wrapper)

  // Act
  await fromRoom(wrapper, 'select', '安靜')

  // Assert
  expect(old.pause).toHaveBeenCalledOnce()
  expect(songOnStand(wrapper)).toBe('安靜')
  expect(playerOf(wrapper).playPause).not.toHaveBeenCalled()
  expect(isInRoom(wrapper)).toBe(true)
  expect(storedPlaces()).toMatchObject({ current: '安靜', slots: ['安靜', null, null] })
  wrapper.unmount()
})

test.each([
  ['[data-test=play]', { room: true, plays: 1, edits: 0 }],
  ['[data-test=read]', { room: false, plays: 0, edits: 0 }],
  ['[data-test=edit]', { room: false, plays: 0, edits: 1 }],
])('test_RollStudio_when_%s_pressed_on_the_shelf_then_goes_straight_there', async (target, expected) => {
  // Arrange
  await storeScore('楓', '楓')
  await storeScore('安靜', '安靜')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  await fromRoom(wrapper, 'shelf')

  // Act
  await pressOnShelf(wrapper, '安靜', target)

  // Assert
  const { playPause, beginEdit } = playerOf(wrapper)
  expect(songOnStand(wrapper)).toBe('安靜')
  expect({ room: isInRoom(wrapper), plays: vi.mocked(playPause).mock.calls.length, edits: vi.mocked(beginEdit).mock.calls.length }).toEqual(expected)
  expect(wrapper.get('.shelf-place').classes()).not.toContain('shown')
  wrapper.unmount()
})

test('test_RollStudio_when_editing_starts_on_the_roll_then_returns_to_it_afterwards', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  await fromRoom(wrapper, 'open', 'read')
  await press(wrapper, '[data-test=to-roll]')
  const isOnRoll = () => wrapper.get('[data-test=to-roll]').attributes('aria-pressed')

  // Act
  playerOf(wrapper).beginEdit()
  gridOf(wrapper).vm.$emit('edit')
  await flushPromises()
  const during = isOnRoll()
  playerOf(wrapper).editing = false
  await flushPromises()

  // Assert
  expect(during).toBe('false')
  expect(isOnRoll()).toBe('true')
  wrapper.unmount()
})

test('test_RollStudio_when_place_and_ribbon_reported_then_remembers_them_for_that_song', async () => {
  // Arrange
  await storeScore('楓', '楓')
  await storeScore('安靜', '安靜')
  storePlaces({ current: '楓', ribbons: { 安靜: 3 } })
  const wrapper = await mountStudio()

  // Act
  gridOf(wrapper).vm.$emit('rest', 41)
  gridOf(wrapper).vm.$emit('update:ribbon', 22)
  await flushPromises()

  // Assert
  expect(storedPlaces()).toMatchObject({ ribbons: { 安靜: 3, 楓: 22 } })
  expect(storedPlaces().beats).toEqual({})
  await fromRoom(wrapper, 'select', '安靜')
  expect(gridOf(wrapper).props('resumeBeat')).toBeUndefined()
  await fromRoom(wrapper, 'select', '楓')
  expect(gridOf(wrapper).props('resumeBeat')).toBe(41)
  expect(gridOf(wrapper).props('ribbon')).toBe(22)
  wrapper.unmount()
})

test('test_RollStudio_when_current_song_deleted_then_clears_the_stand_and_its_marks', async () => {
  // Arrange
  await storeScore('楓', '楓')
  await storeScore('安靜', '安靜')
  storePlaces({ current: '楓', slots: ['楓', '安靜', null], ribbons: { 楓: 22 } })
  const wrapper = await mountStudio()
  await fromRoom(wrapper, 'open', 'read')
  await press(wrapper, '[data-test=to-shelf]')

  // Act
  await wrapper.get('[aria-label="More actions for “楓”"]').trigger('click')
  await press(wrapper, '[data-test=delete]')
  await press(wrapper, '[data-test=confirm]')

  // Assert
  expect(songOnStand(wrapper)).toBeUndefined()
  expect(isInRoom(wrapper)).toBe(true)
  expect(listedSongs(wrapper)).toEqual(['安靜'])
  expect(storedPlaces()).toMatchObject({ slots: [null, '安靜', null], ribbons: {} })
  wrapper.unmount()
})

test('test_RollStudio_when_current_song_renamed_then_stand_uses_new_title', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()

  // Act
  await wrapper.get('[aria-label="More actions for “楓”"]').trigger('click')
  await press(wrapper, '[data-test=rename]')
  await wrapper.get('.rename input').setValue('楓葉')
  await wrapper.get('.rename').trigger('submit')
  await flushPromises()

  // Assert
  expect(songOnStand(wrapper)).toBe('楓葉')
  expect(listedSongs(wrapper)).toEqual(['楓葉'])
  wrapper.unmount()
})

test('test_RollStudio_when_draft_is_reported_again_then_saves_only_changes', async () => {
  // Arrange
  await storeScore('楓', '楓')
  await store.saveDraft('楓', { title: '草稿' }, 0)
  storePlaces({ current: '楓' })
  const mock_save = vi.spyOn(store, 'saveDraft')
  const wrapper = await mountStudio()

  // Act
  gridOf(wrapper).vm.$emit('draftChange', { title: '草稿' })
  await flushPromises()
  const repeated = mock_save.mock.calls.length
  gridOf(wrapper).vm.$emit('draftChange', { title: '新草稿' })
  await flushPromises()

  // Assert
  expect(gridOf(wrapper).props('scoreDraft')).toEqual({ title: '草稿' })
  expect(repeated).toBe(0)
  expect((await store.get('楓'))?.document.draft).toEqual({ title: '新草稿' })
  wrapper.unmount()
})

test('test_RollStudio_when_adding_then_asks_one_question_and_offers_no_examples', async () => {
  // Arrange
  const wrapper = await mountStudio()

  // Act
  await fromRoom(wrapper, 'add')

  // Assert
  expect(wrapper.find('[data-test=wav]').exists()).toBe(true)
  expect(wrapper.find('.roll-intake .examples').exists()).toBe(false)
  await press(wrapper, '[data-test=intake-close]')
  expect(wrapper.find('.roll-intake').exists()).toBe(false)
  wrapper.unmount()
})

test.each([
  // The browser reports a drag that ends outside as a click on what lies around both.
  { condition: 'drag_from_the_link', pressed: '[data-test=link]', open: true },
  { condition: 'press_outside', pressed: '.dim', open: false },
])('test_RollStudio_when_pointer_is_released_outside_the_page_then_closes_only_if_pressed_there ($condition)', async ({ pressed, open }) => {
  // Arrange
  const wrapper = await mountStudio()
  await fromRoom(wrapper, 'add')

  // Act
  await wrapper.get(pressed).trigger('pointerdown')
  await press(wrapper, '.dim')

  // Assert
  expect(wrapper.find('.roll-intake').exists()).toBe(open)
  wrapper.unmount()
})

test.each([
  { condition: 'button', open: (wrapper: VueWrapper) => fromRoom(wrapper, 'shelf'), focused: '.roll-shelf' },
  { condition: 'typing', open: async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '楓', bubbles: true })); await flushPromises() }, focused: 'input[type=search]' },
])('test_RollStudio_when_shelf_opens_by_$condition_then_moves_the_focus_into_it', async ({ open, focused }) => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  document.body.append(wrapper.element)

  // Act
  await open(wrapper)

  // Assert
  expect(document.activeElement).toBe(wrapper.get(focused).element)
  wrapper.unmount()
})

test.each([
  { entrance: '[data-test=to-shelf]', exit: '[data-test=close-shelf]' },
  { entrance: '[data-test=to-intake]', exit: '[data-test=intake-close]' },
])('test_RollStudio_when_page_opened_by_$entrance_is_closed_then_returns_the_focus_there', async ({ entrance, exit }) => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  document.body.append(wrapper.element)
  await fromRoom(wrapper, 'open', 'read')
  const button = wrapper.get<HTMLElement>(entrance)

  // Act: a touch in Safari presses a button without giving it the focus.
  await button.trigger('pointerdown')
  await press(wrapper, entrance)
  await press(wrapper, exit)

  // Assert
  expect(document.activeElement).toBe(button.element)
  wrapper.unmount()
})

test.each([
  // A touch in WebKit focuses what lies around the button.
  { condition: 'touched_button', open: (wrapper: VueWrapper) => press(wrapper, '.room-stub button'), exit: '[data-test=intake-close]', focused: '.room-stub button' },
  { condition: 'typing_after_a_press', open: async (wrapper: VueWrapper) => { await wrapper.get('.room-stub').trigger('keydown', { key: '楓' }); await flushPromises() }, exit: '[data-test=close-shelf]', focused: '.room-stub' },
])('test_RollStudio_when_focus_was_on_the_room_then_closing_returns_it_to_what_opened_the_page ($condition)', async ({ open, exit, focused }) => {
  // Arrange
  const wrapper = await mountStudio()
  document.body.append(wrapper.element)
  await wrapper.get('.room-stub button').trigger('pointerdown')
  wrapper.get<HTMLElement>('.room-stub').element.focus()

  // Act
  await open(wrapper)
  await press(wrapper, exit)

  // Assert
  expect(document.activeElement).toBe(wrapper.get(focused).element)
  wrapper.unmount()
})

test('test_RollStudio_when_job_finishes_while_waiting_then_opens_the_new_score', async () => {
  // Arrange
  trackJob('job-1')
  const { referenceAudio: _, ...result } = buildAudioScoreFixture()
  mock_fetch.mockResolvedValue(completedJob('job-1', { ...result, title: '新歌' }))

  // Act
  const wrapper = await mountStudio()
  await flushPromises()

  // Assert
  expect(songOnStand(wrapper)).toBe('新歌')
  expect(isInRoom(wrapper)).toBe(false)
  expect(wrapper.find('.roll-intake').exists()).toBe(false)
  expect(playerOf(wrapper).playPause).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStudio_when_job_finishes_after_leaving_then_only_tells_the_user', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  trackJob('job-1')
  mock_fetch.mockResolvedValue({ id: 'job-1', title: '新歌', status: 'running', stage: 'separate-piano' })
  const wrapper = await mountStudio()
  const waiting = wrapper.get('.sound h1').text()
  await press(wrapper, '[data-test=intake-close]')
  const { referenceAudio: _, ...result } = buildAudioScoreFixture()
  mock_fetch.mockResolvedValue(completedJob('job-1', { ...result, title: '新歌' }))

  // Act
  await vi.advanceTimersByTimeAsync(1000)
  await flushPromises()
  const before = { song: songOnStand(wrapper), room: isInRoom(wrapper) }
  await press(wrapper, '[data-test=show-finished]')

  // Assert
  expect(waiting).toBe('新歌.wav')
  expect(before).toEqual({ song: '楓', room: true })
  expect(songOnStand(wrapper)).toBe('新歌')
  expect(isInRoom(wrapper)).toBe(false)
  wrapper.unmount()
})

test('test_RollStudio_when_saving_finished_job_fails_then_retry_stores_it_without_transcribing_again', async () => {
  // Arrange
  trackJob('job-1')
  const { referenceAudio: _, ...result } = buildAudioScoreFixture()
  mock_fetch.mockResolvedValue(completedJob('job-1', { ...result, title: '新歌' }))
  const mock_create = vi.spyOn(store, 'create').mockRejectedValueOnce(new Error('disk'))
  const wrapper = await mountStudio()
  const problem = wrapper.get('.sound [role=alert]').text()

  // Act
  await press(wrapper, '[data-test=retry-save]')

  // Assert
  expect(problem).not.toBe('')
  expect(mock_create).toHaveBeenCalledTimes(2)
  expect(songOnStand(wrapper)).toBe('新歌')
  expect(mock_fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0)
  wrapper.unmount()
})

test('test_RollStudio_when_wav_dropped_then_opens_the_sheet_with_that_file_and_keeps_the_song', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()

  // Act
  await drop(wrapper, new File(['RIFF0000WAVEtest'], '新歌.wav'))

  // Assert
  expect(songOnStand(wrapper)).toBe('楓')
  expect(wrapper.get('.sound h1').text()).toBe('新歌.wav')
  expect(wrapper.get('[data-test=start]').text()).toBe('Create piano score')
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStudio_when_non_wav_dropped_then_explains_until_the_sheet_is_opened_again', async () => {
  // Arrange
  const wrapper = await mountStudio()

  // Act
  await drop(wrapper, new File(['x'], 'song.mp3'))
  const problem = wrapper.get('.sources [role=alert]').text()
  await press(wrapper, '[data-test=intake-close]')
  await fromRoom(wrapper, 'add')

  // Assert
  expect(problem).toContain('WAV')
  expect(wrapper.find('.sources [role=alert]').exists()).toBe(false)
  wrapper.unmount()
})

test('test_RollStudio_when_score_file_dropped_then_adds_it_after_confirmation_without_changing_the_stand', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const { document, source } = (await store.get('楓'))!
  const audio = new Blob([new Uint8Array(readPianoFlac())])
  const file = await exportScoreFile({ source, document: { ...document, title: '安靜' }, audio })
  vi.stubGlobal('OfflineAudioContext', class { async decodeAudioData() { return { duration: 28 } } })
  const wrapper = await mountStudio()

  // Act
  await drop(wrapper, file)
  await vi.waitFor(() => expect(wrapper.get('.confirm h2').text()).toBe('Import “安靜”?'))
  await press(wrapper, '[data-test=confirm]')

  // Assert
  await vi.waitFor(() => expect(listedSongs(wrapper)).toHaveLength(2))
  expect(listedSongs(wrapper)).toContain('安靜')
  expect(songOnStand(wrapper)).toBe('楓')
  wrapper.unmount()
})

test('test_RollStudio_when_something_covers_the_score_then_its_shortcuts_stay_quiet', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  await fromRoom(wrapper, 'open', 'read')
  const mock_shortcut = vi.fn()
  window.addEventListener('keydown', mock_shortcut)
  const pressKeys = () => {
    for (const code of ['KeyF', 'KeyA']) document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }))
  }

  // Act
  pressKeys()
  await press(wrapper, '[data-test=to-roll]')
  pressKeys()

  // Assert
  expect(mock_shortcut.mock.calls.map(([event]) => event.code)).toEqual(['KeyF', 'KeyA', 'KeyA'])
  window.removeEventListener('keydown', mock_shortcut)
  wrapper.unmount()
})

test('test_RollStudio_when_walking_in_the_room_then_letters_are_steps_and_slash_searches', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  const floor = Object.assign(document.createElement('canvas'), { tabIndex: -1 })
  floor.dataset.walking = 'true'
  document.body.append(floor)
  const isShelfOpen = () => wrapper.get('.shelf-place').classes().includes('shown')
  const type = async (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    floor.dispatchEvent(event)
    await flushPromises()
    return { open: isShelfOpen(), typed: !event.defaultPrevented }
  }

  // Act
  const results = [await type('w'), await type('楓'), await type('/')]

  // Assert: the slash itself must not land in the search field.
  expect(results).toEqual([{ open: false, typed: true }, { open: false, typed: true }, { open: true, typed: false }])
  floor.remove()
  wrapper.unmount()
})

test('test_RollStudio_when_typing_in_the_room_then_opens_the_shelf_but_space_does_not', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  const isShelfOpen = () => wrapper.get('.shelf-place').classes().includes('shown')
  const type = async (key: string) => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    await flushPromises()
    return isShelfOpen()
  }

  // Act
  const opened = [await type(' '), await type('Shift'), await type('楓')]
  await wrapper.get('.shelf-place').trigger('keydown', { key: 'Escape' })
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await flushPromises()

  // Assert
  expect(opened).toEqual([false, false, true])
  expect(isShelfOpen()).toBe(false)
  wrapper.unmount()
})

test('test_RollStudio_when_stopping_from_room_then_stops_the_shared_player', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  const player = playerOf(wrapper)
  // Act
  await fromRoom(wrapper, 'stop')
  // Assert
  expect(player.stop).toHaveBeenCalledOnce()
  expect(player.pause).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollStudio_when_playing_the_loading_song_from_the_shelf_then_keeps_its_start_request', async () => {
  // Arrange
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  const wrapper = await mountStudio()
  const player = playerOf(wrapper)
  player.status = 'loading'
  await fromRoom(wrapper, 'shelf')

  // Act
  await pressOnShelf(wrapper, '楓', '[data-test=play]')

  // Assert
  expect(player.playPause).not.toHaveBeenCalled()
  expect(player.pause).not.toHaveBeenCalled()
  expect(wrapper.get('.shelf-place').classes()).not.toContain('shown')
  wrapper.unmount()
})

function keyPress(key: string, options: KeyboardEventInit = {}, target: Element = document.body): boolean {
  return target.dispatchEvent(new KeyboardEvent('keydown', { code: key === ' ' ? 'Space' : key, key, bubbles: true, cancelable: true, ...options }))
}

async function mountKeys(): Promise<VueWrapper> {
  await storeScore('楓', '楓')
  storePlaces({ current: '楓' })
  return mountStudio()
}

test('test_RollStudio_when_walking_or_orbiting_then_only_orbit_uses_arrows_for_playback', async () => {
  // Arrange
  const wrapper = await mountKeys()
  const player = playerOf(wrapper)
  const room = roomOf(wrapper).vm as unknown as { orbit: boolean; play: () => void; move: (event: KeyboardEvent) => boolean }
  // Act
  keyPress('ArrowDown')
  keyPress('ArrowRight')
  keyPress(' ')
  keyPress(' ', { repeat: true })
  keyPress('Home')
  keyPress('-', { code: 'Minus' })
  // Assert
  expect(room.move).toHaveBeenCalledTimes(2)
  expect(room.play).toHaveBeenCalledTimes(2)
  expect(player.stop).toHaveBeenCalledOnce()
  expect(player.setTempo).toHaveBeenCalledWith(85)
  expect(player.locate).not.toHaveBeenCalled()
  expect(wrapper.find('.shelf-place.shown').exists()).toBe(false)
  room.orbit = true
  keyPress('ArrowDown')
  keyPress('ArrowRight')
  await flushPromises()
  expect(player.locate).toHaveBeenCalledWith(1 / player.version.measures.length)
  expect(gridOf(wrapper).props('volume')).toBe(95)
  wrapper.unmount()
})

test.each(['score', 'roll'])('test_RollStudio_when_%s_receives_keys_then_shares_transport_and_respects_controls', async surface => {
  // Arrange
  const wrapper = await mountKeys()
  const player = playerOf(wrapper)
  await fromRoom(wrapper, 'open', 'read')
  if (surface === 'roll') await press(wrapper, '[data-test=to-roll]')
  player.position.measureProgress = 0.5
  // Act
  keyPress(' ')
  keyPress('ArrowRight', { shiftKey: true })
  keyPress('ArrowLeft', { shiftKey: true })
  keyPress('+', { code: 'Equal', shiftKey: true })
  keyPress('ArrowDown')
  keyPress('Home')
  keyPress('Home', { repeat: true })
  // Assert
  expect(player.playPause).toHaveBeenCalledTimes(2)
  expect(player.stop).toHaveBeenCalledOnce()
  expect(player.locate).toHaveBeenNthCalledWith(1, .75 / player.version.measures.length)
  expect(player.locate).toHaveBeenNthCalledWith(2, .25 / player.version.measures.length)
  expect(player.setTempo).toHaveBeenCalledWith(95)
  await flushPromises()
  expect(gridOf(wrapper).props('volume')).toBe(95)
  expect(keyPress(' ', {}, wrapper.get('[data-test=to-roll]').element)).toBe(true)
  expect(keyPress('ArrowLeft', { ctrlKey: true })).toBe(true)
  expect(keyPress(' ', { isComposing: true })).toBe(true)
  await press(wrapper, '[data-test=to-shelf]')
  expect(keyPress(' ')).toBe(true)
  expect(keyPress('Home')).toBe(true)
  expect(player.playPause).toHaveBeenCalledTimes(2)
  wrapper.unmount()
})

test('test_RollStudio_when_selecting_or_reading_then_leaves_arrows_to_the_score', async () => {
  // Arrange
  const wrapper = await mountKeys()
  await fromRoom(wrapper, 'open', 'read')
  const grid = gridOf(wrapper).vm.$.exposed!
  // Act & Assert
  for (const mode of ['selecting', 'reading']) {
    grid[mode] = true
    await flushPromises()
    expect(wrapper.get('.desk > .bar').element.hasAttribute('inert')).toBe(mode === 'reading')
    expect(keyPress('ArrowRight')).toBe(mode === 'selecting')
    expect(keyPress('ArrowUp')).toBe(mode === 'selecting')
    expect(keyPress(' ')).toBe(false)
    grid[mode] = false
  }
  expect(grid.turnPage.mock.calls).toEqual([[1], [-1]])
  expect(playerOf(wrapper).locate).not.toHaveBeenCalled()
  wrapper.unmount()
})

test.each(['range', 'slider', 'button', 'summary'])('test_RollStudio_when_pointer_used_on_%s_then_shortcut_runs_once_until_tab', async kind => {
  // Arrange
  const wrapper = await mountKeys()
  await fromRoom(wrapper, 'open', 'read')
  const host = wrapper.get('main').element
  const control = document.createElement(kind === 'range' ? 'input' : kind === 'summary' ? 'summary' : 'button')
  if (kind === 'range') control.setAttribute('type', 'range')
  if (kind === 'slider') control.setAttribute('role', 'slider')
  const mock_localKey = vi.fn()
  control.addEventListener('keydown', mock_localKey)
  host.append(control)
  document.body.append(host)
  try {
    // Act
    const target = kind === 'button' ? control.appendChild(document.createElement('span')) : control
    target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    // A click replaces a play icon with a pause icon before the next keystroke.
    if (kind === 'button') target.remove()
    keyPress(' ', {}, control)
    keyPress('Home', {}, control)
    keyPress('ArrowRight', {}, control)
    // Assert
    expect(playerOf(wrapper).playPause).toHaveBeenCalledTimes(2)
    expect(playerOf(wrapper).locate).toHaveBeenCalledOnce()
    expect(mock_localKey).not.toHaveBeenCalled()
    const option = host.appendChild(document.createElement('button'))
    option.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    option.remove()
    // Closing the menu returns focus to its trigger.
    control.focus()
    expect(keyPress('Home', {}, control)).toBe(false)
    expect(playerOf(wrapper).playPause).toHaveBeenCalledTimes(3)
    keyPress('Tab')
    keyPress('ArrowRight', {}, control)
    expect(mock_localKey).toHaveBeenCalledOnce()
    expect(playerOf(wrapper).locate).toHaveBeenCalledOnce()
    host.insertAdjacentHTML('beforeend', '<div class="score-controls"><button aria-expanded="true"></button></div>')
    expect(keyPress('Home')).toBe(true)
  } finally {
    host.remove()
    wrapper.unmount()
  }
})
