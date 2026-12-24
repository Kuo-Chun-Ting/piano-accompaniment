// @vitest-environment nuxt
import { beforeEach, expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
// The fixture replaces the score store, so it loads before the component.
import { mock_fetch } from '../fixtures/audioWorkspace'
import RollIntake from '../../components/RollIntake.vue'
import { useRollIntake } from '../../composables/useRollIntake'
import { useScoreLibrary } from '../../composables/useScoreLibrary'
import { buildAudioWavFixture } from '../fixtures/audioScore'

const { mock_create, mock_record, mock_access } = vi.hoisted(() => ({ mock_create: vi.fn(), mock_record: vi.fn(), mock_access: vi.fn() }))
vi.mock('../../shared/clip/player', () => ({ createPlayer: mock_create }))
vi.mock('../../shared/clip/record', () => ({ recordClip: mock_record }))
vi.mock('../../shared/clip/access', () => ({ canRecordClip: mock_access }))

const LINK = 'https://youtu.be/abcdefghijk'
const stub_player = {
  duration: 220, title: 'Song', position: 0, state: 'paused', muted: false, valid: true, volume: 100,
  seek: vi.fn(), reloadFrame: vi.fn(), play: vi.fn(), preview: vi.fn(), pause: vi.fn(), destroy: vi.fn(),
}
beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/studio')
  mock_access.mockReturnValue(true)
  mock_create.mockResolvedValue(stub_player)
})

async function mountIntake() {
  const mock_sound = vi.fn()
  const Host = defineComponent({
    setup: () => ({ intake: useRollIntake(useScoreLibrary(), { shown: () => true, finished: vi.fn() }) }),
    render() {
      return h(RollIntake, { intake: this.intake, onSound: mock_sound })
    },
  })
  const wrapper: VueWrapper = await mountSuspended(Host, { attachTo: document.body, global: { stubs: { RollSound: true } } })
  return { wrapper, mock_sound }
}

async function pasteLink(wrapper: VueWrapper, link: string): Promise<void> {
  const field = wrapper.get<HTMLInputElement>('[data-test=link]')
  field.element.value = link
  await field.trigger('input', { inputType: 'insertFromPaste' })
  await flushPromises()
}
async function sendLink(wrapper: VueWrapper, link: string): Promise<void> {
  await pasteLink(wrapper, link)
  await wrapper.get('.sources form').trigger('submit')
  await flushPromises()
}
function isScreenDown(wrapper: VueWrapper): boolean {
  return wrapper.get('.roll-intake').classes().includes('showing')
}

test.each([
  { version: 'A', pointer: 'fine', focused: '[data-test=link]' },
  { version: 'B', pointer: 'fine', focused: '[data-test=link]' },
  // A field in focus raises the keyboard, so on touch it waits for a tap.
  { version: 'A', pointer: 'coarse', focused: '.sources' },
  { version: 'B', pointer: 'coarse', focused: '.sources' },
])('test_RollIntake_when_$version_opens_with_a_$pointer_pointer_then_focuses_$focused', async ({ version, pointer, focused }) => {
  // Arrange
  window.history.replaceState(null, '', '/studio?intake=' + version)
  const stub_matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: query === `(pointer: ${pointer})` }) as MediaQueryList)

  // Act
  const { wrapper } = await mountIntake()

  // Assert
  await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get(focused).element))
  wrapper.unmount()
  stub_matchMedia.mockRestore()
})

test.each(['A', 'B'])('test_RollIntake_when_link_is_pasted_on_%s_then_waits_for_the_load_button', async version => {
  // Arrange
  window.history.replaceState(null, '', '/studio?intake=' + version)
  const { wrapper } = await mountIntake()
  const load = wrapper.get<HTMLButtonElement>('.sources form button')
  const empty = load.element.disabled

  // Act
  await pasteLink(wrapper, LINK)
  const pasted = { loads: mock_create.mock.calls.length, down: isScreenDown(wrapper), disabled: load.element.disabled }
  load.element.click()
  await vi.waitFor(() => expect(isScreenDown(wrapper)).toBe(true))

  // Assert
  expect(empty).toBe(true)
  expect(pasted).toEqual({ loads: 0, down: false, disabled: false })
  expect(mock_create).toHaveBeenCalledOnce()
  wrapper.unmount()
})

test('test_RollIntake_when_link_is_sent_again_while_loading_then_loads_it_once', async () => {
  // Arrange
  const video = Promise.withResolvers<typeof stub_player>()
  mock_create.mockReturnValueOnce(video.promise)
  const { wrapper } = await mountIntake()
  await pasteLink(wrapper, LINK)
  const form = wrapper.get('.sources form')

  // Act: twice before the page is redrawn, and once after.
  void form.trigger('submit')
  void form.trigger('submit')
  await flushPromises()
  await form.trigger('submit')
  video.resolve(stub_player)
  await flushPromises()

  // Assert
  expect(mock_create).toHaveBeenCalledOnce()
  expect(isScreenDown(wrapper)).toBe(true)
  wrapper.unmount()
})

test('test_RollIntake_when_link_is_sent_then_lowers_the_screen_once_the_video_plays', async () => {
  // Arrange
  const video = Promise.withResolvers<typeof stub_player>()
  mock_create.mockReturnValueOnce(video.promise)
  const { wrapper } = await mountIntake()

  // Act
  await sendLink(wrapper, LINK)
  const loading = { down: isScreenDown(wrapper), status: wrapper.get('.sources [role=status]').text() }
  video.resolve(stub_player)
  await flushPromises()

  // Assert
  expect(loading).toEqual({ down: false, status: 'Loading video…' })
  expect(mock_create.mock.calls[0]![1]).toBe('abcdefghijk')
  expect(isScreenDown(wrapper)).toBe(true)
  wrapper.unmount()
})

test('test_RollIntake_when_video_cannot_play_then_keeps_the_paper_and_the_link', async () => {
  // Arrange
  mock_create.mockRejectedValueOnce(new Error('blocked'))
  const { wrapper } = await mountIntake()

  // Act
  await sendLink(wrapper, LINK)

  // Assert
  expect(isScreenDown(wrapper)).toBe(false)
  expect(wrapper.get('.sources [role=alert]').text()).toContain('Unable to play')
  expect(wrapper.get<HTMLInputElement>('[data-test=link]').element.value).toBe(LINK)
  expect(wrapper.find('.clip-editor').exists()).toBe(false)
  wrapper.unmount()
})

test('test_RollIntake_when_theatre_video_fails_while_the_card_folds_then_keeps_the_card_and_the_reason', async () => {
  // Arrange
  window.history.replaceState(null, '', '/studio?intake=B')
  // A video that may not be embedded gets ready first and reports the error afterwards.
  mock_create.mockResolvedValueOnce({ ...stub_player, duration: 0, state: 'waiting' })
  const { wrapper } = await mountIntake()
  await sendLink(wrapper, LINK)
  const folding = wrapper.find('.card.folding').exists()

  // Act
  mock_create.mock.calls[0]![3]()
  await flushPromises()
  await new Promise(resolve => setTimeout(resolve, 600))

  // Assert
  expect(folding).toBe(true)
  expect(wrapper.get('.card').classes()).toContain('open')
  expect(wrapper.get('.card [role=alert]').text()).toContain('Unable to play')
  expect(wrapper.get<HTMLInputElement>('.card [data-test=link]').element.value).toBe(LINK)
  wrapper.unmount()
})

test('test_RollIntake_when_text_is_not_a_video_then_explains_without_loading', async () => {
  // Arrange
  const { wrapper } = await mountIntake()

  // Act
  await pasteLink(wrapper, 'hello')
  const early = wrapper.find('.sources [role=alert]').exists()
  await wrapper.get('.sources form').trigger('submit')

  // Assert
  expect(early).toBe(false)
  expect(wrapper.get('[data-test=link]').attributes('aria-invalid')).toBe('true')
  expect(wrapper.find('.sources [role=alert]').exists()).toBe(true)
  expect(mock_create).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_RollIntake_when_another_video_is_wanted_then_returns_to_the_paper_with_the_link', async () => {
  // Arrange
  const { wrapper } = await mountIntake()
  await sendLink(wrapper, LINK)

  // Act
  await wrapper.get('.clip-editor header button:last-child').trigger('click')
  await flushPromises()

  // Assert
  expect(isScreenDown(wrapper)).toBe(false)
  expect(wrapper.get<HTMLInputElement>('[data-test=link]').element.value).toBe(LINK)
  expect(stub_player.destroy).toHaveBeenCalledOnce()
  wrapper.unmount()
})

test('test_RollIntake_when_recorded_then_shows_the_sound_and_keeps_it_while_choosing_again', async () => {
  // Arrange
  const file = new File([new Uint8Array(buildAudioWavFixture(3))], 'Song.wav', { type: 'audio/wav' })
  mock_record.mockResolvedValueOnce(file)
  const { wrapper, mock_sound } = await mountIntake()
  await sendLink(wrapper, LINK)

  // Act
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  const recorded = { down: isScreenDown(wrapper), title: wrapper.get('.sound h1').text() }
  await wrapper.get('[data-test=reselect]').trigger('click')
  await flushPromises()
  const again = isScreenDown(wrapper)
  await wrapper.get('.clip-back').trigger('click')
  await flushPromises()

  // Assert
  expect(mock_sound).toHaveBeenCalledOnce()
  expect(recorded).toEqual({ down: false, title: 'Song.wav' })
  expect(again).toBe(true)
  expect(wrapper.get('.sound h1').text()).toBe('Song.wav')
  expect(wrapper.get('[data-test=start]').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test.each(['A', 'B'])('test_RollIntake_when_clip_is_shown_on_%s_then_leaves_the_cursors_to_the_system', async version => {
  // Arrange
  window.history.replaceState(null, '', '/studio?intake=' + version)
  const { wrapper } = await mountIntake()

  // Act
  await sendLink(wrapper, LINK)
  await vi.waitFor(() => expect(isScreenDown(wrapper)).toBe(true))

  // Assert: a drawn hand could only come from outside the styles.
  expect(wrapper.get('.cinema').attributes('style')).toBeUndefined()
  wrapper.unmount()
})

test.each([
  { language: 'en', words: {
    change: 'Change link', length: '60 s', share: 'Share this tab with audio', recording: '00:15 / 01:00', cancel: 'Cancel',
    tools: ['Download', 'Reselect', 'Remove'], start: 'Create piano score', stage: 'Recognizing notes',
  } },
  { language: 'zh-TW', words: {
    change: '換連結', length: '60 秒', share: '請分享此分頁和音訊', recording: '00:15 / 01:00', cancel: '取消',
    tools: ['下載', '重選', '移除'], start: '寫成琴譜', stage: '辨識音符',
  } },
] as const)('test_RollIntake_when_a_clip_is_made_then_every_page_shows_only_the_agreed_words ($language)', async ({ language, words }) => {
  // Arrange
  const take = Promise.withResolvers<File>()
  mock_record.mockReturnValueOnce(take.promise)
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValue({ id: 'job', title: 'Song', status: 'running', stage: 'transcribe-midi' })
  const { wrapper } = await mountIntake()
  const { $i18n } = wrapper.getComponent(RollIntake).vm
  $i18n.locale = language
  const headings = wrapper.findAll('.sources :is(h1, h2)').length

  // Act
  await sendLink(wrapper, LINK)
  const change = wrapper.get('.clip-editor header button').text()
  const length = wrapper.get('.clip-buttons output').text()
  await wrapper.get('.clip-record').trigger('click')
  const share = wrapper.get('.clip-buttons [role=status]').text()
  mock_record.mock.calls[0]![2].progress(15)
  await flushPromises()
  const recording = wrapper.get('.clip-buttons [role=timer]').text()
  const cancel = wrapper.get('.clip-cancel').text()
  take.resolve(new File([new Uint8Array(buildAudioWavFixture(3))], 'Song.wav', { type: 'audio/wav' }))
  await flushPromises()
  const tools = wrapper.findAll('.sound .tools button').map(button => button.text())
  const start = wrapper.get('[data-test=start]').text()
  await wrapper.get('[data-test=start]').trigger('click')
  await flushPromises()
  const stage = wrapper.get('.next [role=status]').text()

  // Assert
  expect(headings).toBe(0)
  expect({ change, length, share, recording, cancel, tools, start, stage }).toEqual(words)
  wrapper.unmount()
  $i18n.locale = 'en'
})

test('test_RollIntake_when_loading_and_clipping_then_keeps_the_removed_titles_for_screen_readers', async () => {
  // Arrange
  const video = Promise.withResolvers<typeof stub_player>()
  mock_create.mockReturnValueOnce(video.promise)
  mock_record.mockReturnValueOnce(new Promise(() => {}))
  const { wrapper } = await mountIntake()
  const read = (selector: string) => ({ text: wrapper.get(selector).text(), unseen: wrapper.get(selector).classes().includes('unseen') })

  // Act
  await sendLink(wrapper, LINK)
  const loading = read('.sources [role=status]')
  video.resolve(stub_player)
  await flushPromises()
  const clip = read('.clip-editor h2')
  await wrapper.get('.clip-record').trigger('click')

  // Assert
  expect(wrapper.find('.sources').exists()).toBe(false)
  expect(loading).toEqual({ text: 'Loading video…', unseen: true })
  expect(clip).toEqual({ text: 'Select clip', unseen: true })
  expect(read('.clip-editor h2')).toEqual({ text: 'Recording', unseen: true })
  expect(wrapper.get('.clip-cancel').attributes('aria-label')).toBe('Cancel recording')
  wrapper.unmount()
})

test('test_RollIntake_when_recording_is_cancelled_then_stain_follows_the_take_and_the_clip_stays', async () => {
  // Arrange
  mock_record.mockReturnValueOnce(new Promise(() => {}))
  const { wrapper } = await mountIntake()
  await sendLink(wrapper, LINK)
  await wrapper.get<HTMLInputElement>('[data-time=end]').setValue('45')
  await wrapper.get<HTMLInputElement>('[data-time=start]').setValue('15')
  const stain = () => wrapper.get<HTMLElement>('.timeline').element.style.getPropertyValue('--recorded')

  // Act
  const before = stain()
  await wrapper.get('.clip-record').trigger('click')
  const waiting = stain()
  mock_record.mock.calls[0]![2].progress(12)
  await flushPromises()
  const recorded = stain()
  await wrapper.get('.clip-cancel').trigger('click')
  await flushPromises()

  // Assert
  expect({ before, waiting, recorded, after: stain() }).toEqual({ before: '', waiting: '0%', recorded: '40%', after: '' })
  expect(['start', 'end'].map(side => wrapper.get<HTMLInputElement>(`[data-time=${side}]`).element.value)).toEqual(['00:15', '00:45'])
  expect(isScreenDown(wrapper)).toBe(true)
  expect(wrapper.find('.sound').exists()).toBe(false)
  wrapper.unmount()
})

test('test_RollIntake_when_service_is_starting_then_only_says_how_long_it_takes', async () => {
  // Arrange
  mock_record.mockResolvedValueOnce(new File([new Uint8Array(buildAudioWavFixture(3))], 'Song.wav', { type: 'audio/wav' }))
  mock_fetch.mockReturnValueOnce(new Promise(() => {}))
  const { wrapper } = await mountIntake()
  await sendLink(wrapper, LINK)
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })

  // Act
  await wrapper.get('[data-test=start]').trigger('click')
  await vi.advanceTimersByTimeAsync(2000)

  // Assert
  expect(wrapper.get('.next [role=status]').text()).toContain('Starting transcription service')
  expect(wrapper.get('.sound .hint').text()).toBe('Starting takes about a minute.')
  wrapper.unmount()
  vi.useRealTimers()
})

test('test_RollIntake_when_clip_is_shown_then_buttons_have_names_but_no_tooltips', async () => {
  // Arrange
  const { wrapper } = await mountIntake()

  // Act
  await sendLink(wrapper, LINK)
  const buttons = wrapper.findAll('.roll-intake button')

  // Assert
  const times = wrapper.findAll('[data-time]')
  expect(times).toHaveLength(2)
  for (const field of times) {
    expect(field.attributes('title')).toBeUndefined()
    expect(field.attributes('aria-label')).toBeTruthy()
  }
  expect(buttons.length).toBeGreaterThan(5)
  expect(buttons.filter(button => button.attributes('title')).map(button => button.classes())).toEqual([])
  expect(buttons.filter(button => !button.attributes('aria-label') && !button.text()).map(button => button.classes())).toEqual([])
  wrapper.unmount()
})

test.each(['?', '?intake=B'])('test_RollIntake_when_browser_cannot_record_on_%s_then_says_so_only_after_record_is_pressed', async search => {
  // Arrange
  mock_access.mockReturnValue(false)
  window.history.replaceState(null, '', '/studio' + search)
  const { wrapper, mock_sound } = await mountIntake()
  await sendLink(wrapper, LINK)
  await wrapper.get<HTMLInputElement>('[data-time=start]').setValue('90')
  await wrapper.get('.playhead').trigger('keydown', { key: 'ArrowRight' })
  const early = wrapper.find('.clip-notice').exists()

  // Act
  await wrapper.get('.clip-record').trigger('click')
  const notice = wrapper.get('.clip-notice').text()
  await wrapper.get('.clip-notice button').trigger('click')

  // Assert
  expect(early).toBe(false)
  expect(notice).toContain('Chrome')
  expect(wrapper.find('.clip-notice').exists()).toBe(false)
  expect(mock_record).not.toHaveBeenCalled()
  expect(stub_player.pause).not.toHaveBeenCalled()
  expect(mock_sound).not.toHaveBeenCalled()
  expect(wrapper.get<HTMLInputElement>('[data-time=start]').element.value).toBe('01:30')
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('95')
  wrapper.unmount()
})

test.each([
  // The browser reports a drag that ends beside the cloth as a click on what lies around both.
  { condition: 'drag_from_a_peg', pressed: '[data-side=end]', closed: undefined },
  { condition: 'press_beside_the_cloth', pressed: '.roll-cloth', closed: [[]] },
])('test_RollIntake_when_pointer_is_released_beside_the_cloth_then_closes_only_if_pressed_there ($condition)', async ({ pressed, closed }) => {
  // Arrange
  const { wrapper } = await mountIntake()
  await sendLink(wrapper, LINK)

  // Act
  await wrapper.get(pressed).trigger('pointerdown')
  await wrapper.get('.roll-cloth').trigger('click')

  // Assert
  expect(wrapper.getComponent(RollIntake).emitted('close')).toEqual(closed)
  wrapper.unmount()
})

test('test_RollIntake_when_shown_as_a_theatre_then_asks_on_a_card_and_drops_the_cloth_for_the_video', async () => {
  // Arrange
  window.history.replaceState(null, '', '/studio?intake=B')
  const { wrapper } = await mountIntake()
  const before = { card: wrapper.find('.card .sources').exists(), cloth: wrapper.get('.roll-cloth').classes().includes('hung') }

  // Act
  await sendLink(wrapper, LINK)
  await vi.waitFor(() => expect(wrapper.find('.card').exists()).toBe(false))
  await flushPromises()

  // Assert
  expect(before).toEqual({ card: true, cloth: false })
  expect(wrapper.get('.roll-cloth').classes()).toContain('hung')
  expect(isScreenDown(wrapper)).toBe(true)
  wrapper.unmount()
})
