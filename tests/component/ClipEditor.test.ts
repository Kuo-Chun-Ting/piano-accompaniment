// @vitest-environment nuxt
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mountAudio, mock_fetch, store, storeScore } from '../fixtures/audioWorkspace'
import { buildAudioScoreFixture, buildAudioWavFixture, completedJob } from '../fixtures/audioScore'

const { mock_preview, mock_play, mock_pause, mock_create, mock_record, mock_destroy } = vi.hoisted(() => ({
  mock_preview: vi.fn(), mock_play: vi.fn(), mock_pause: vi.fn(), mock_create: vi.fn(), mock_record: vi.fn(), mock_destroy: vi.fn(),
}))
vi.mock('../../shared/clip/player', () => ({ createPlayer: mock_create }))
vi.mock('../../shared/clip/record', () => ({ recordClip: mock_record }))
vi.mock('../../shared/clip/access', () => ({ canRecordClip: () => true }))

const stub_player = {
  duration: 220, title: 'Song', position: 0, state: 'paused', muted: false, valid: true, volume: 100,
  seek: vi.fn(), reloadFrame: vi.fn(), play: mock_play, preview: mock_preview, pause: mock_pause, destroy: mock_destroy,
}
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(stub_player, { duration: 220, position: 0, state: 'paused', muted: false, volume: 100 })
  mock_create.mockResolvedValue(stub_player)
})
afterEach(() => vi.useRealTimers())

async function editor(id = 'abcdefghijk') {
  const wrapper = await mountAudio()
  if (wrapper.find('.new-score').exists()) await wrapper.get('.new-score').trigger('click')
  await wrapper.get('.youtube-source').trigger('click')
  await wrapper.get('input[type=url]').setValue('https://youtu.be/' + id)
  await wrapper.get('.clip-link').trigger('submit')
  await flushPromises()
  return wrapper
}

test('test_ClipEditor_when_new_link_then_can_record_but_preview_never_captures', async () => {
  // Arrange
  const wrapper = await editor('ZYXwvUtSrQ0')
  // Act
  await wrapper.get('.clip-listen').trigger('click')
  await wrapper.get('[data-side=start]').trigger('keydown', { key: 'ArrowRight' })
  // Assert
  expect(mock_preview.mock.calls).toEqual([[0], [5]])
  expect(mock_play).not.toHaveBeenCalled()
  expect(mock_pause).not.toHaveBeenCalled()
  expect(wrapper.find('.clip-record').exists()).toBe(true)
  expect(mock_create.mock.calls[0]![1]).toBe('ZYXwvUtSrQ0')
  expect(mock_record).not.toHaveBeenCalled()
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
  expect(mock_destroy).toHaveBeenCalledOnce()
})

test('test_ClipEditor_when_opened_before_shelf_loads_then_direct_transcription_opens_the_score', async () => {
  // Arrange
  const shelf = Promise.withResolvers<Awaited<ReturnType<typeof store.list>>>()
  vi.spyOn(store, 'list').mockReturnValueOnce(shelf.promise)
  const wrapper = await editor()
  const file = new File([new Uint8Array(buildAudioWavFixture(8))], 'Clip.wav')
  mock_record.mockResolvedValueOnce(file)
  mock_fetch.mockResolvedValueOnce({ ready: true })
    .mockResolvedValueOnce({ id: 'job', status: 'running', stage: 'starting' })
    .mockResolvedValueOnce(completedJob('job', { ...buildAudioScoreFixture(), referenceAudio: undefined }))
    .mockResolvedValueOnce(undefined) // Delete the saved job from the server.
  // Act
  shelf.resolve([])
  await flushPromises()
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  // Assert
  expect((await store.get('job'))?.document.title).toBe('Audio Fixture')
  expect(wrapper.findComponent({ name: 'ArrangementGrid' }).exists()).toBe(true)
  wrapper.unmount()
})

test('test_ClipEditor_when_recorded_then_previews_downloads_and_retries_same_file_after_reopening', async () => {
  // Arrange
  await storeScore()
  const file = new File([new Uint8Array(buildAudioWavFixture(3))], 'Song 0002–0005.wav', { type: 'audio/wav' })
  mock_record.mockResolvedValueOnce(file).mockRejectedValueOnce(new Error('interrupted'))
  const wrapper = await editor()
  // Act
  await wrapper.get('.clip-listen').trigger('click')
  await wrapper.get('[data-time=start]').setValue('00:02')
  await wrapper.get('[data-time=end]').setValue('00:05')
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  // Assert
  expect(mock_record).toHaveBeenCalledOnce()
  expect(mock_record.mock.calls[0]![1]).toEqual({ start: 2, end: 5 })
  expect(wrapper.get('.filename').text()).toBe(file.name)
  expect(wrapper.find('.clip-download').exists()).toBe(true)
  expect(mock_fetch).not.toHaveBeenCalled()
  await wrapper.get('.reselect-clip').trigger('click')
  await flushPromises()
  expect(wrapper.get('[data-time=start]').element).toHaveProperty('value', '00:02')
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  await wrapper.get('.clip-back').trigger('click')
  expect(wrapper.get('.filename').text()).toBe(file.name)
  mock_fetch.mockRejectedValueOnce(new Error('unavailable'))
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  await wrapper.get('.close-upload').trigger('click')
  await wrapper.get('.new-score').trigger('click')
  expect(wrapper.get('.filename').text()).toBe(file.name)
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValue({ id: 'job', title: 'Song', status: 'running', stage: 'starting' })
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  expect(mock_fetch.mock.calls.find(call => call[1]?.method === 'POST')?.[1].body).toBe(file)
  wrapper.unmount()
})

test('test_ClipEditor_when_cancelled_then_ignores_late_result_and_preserves_selection', async () => {
  // Arrange
  let finish!: (value: File) => void
  mock_record.mockReturnValueOnce(new Promise<File>(resolve => { finish = resolve }))
  const wrapper = await editor()
  // Act
  await wrapper.get('.clip-record').trigger('click')
  await wrapper.get('.clip-cancel').trigger('click')
  finish(new File(['RIFF0000WAVE'], 'late.wav'))
  await flushPromises()
  // Assert
  expect(wrapper.get('.clip-record').attributes('aria-pressed')).toBe('false')
  expect(wrapper.find('.filename').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_peer_starts_during_recording_then_keeps_our_take_and_waits', async () => {
  // Arrange
  let finish!: (value: File) => void
  mock_record.mockReturnValueOnce(new Promise<File>(resolve => { finish = resolve }))
  const wrapper = await editor()
  await wrapper.get('.clip-record').trigger('click')
  // Act
  const key = 'audio-score-job'
  localStorage.setItem(key, JSON.stringify({ attempt: 'other', fileName: 'other.wav', stage: 'uploading' }))
  window.dispatchEvent(new StorageEvent('storage', { key }))
  await flushPromises()
  finish(new File([new Uint8Array(buildAudioWavFixture(3))], 'mine.wav', { type: 'audio/wav' }))
  await flushPromises()
  // Assert
  expect(wrapper.get('.filename').text()).toBe('mine.wav')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeDefined()
  localStorage.removeItem(key)
  window.dispatchEvent(new StorageEvent('storage', { key }))
  await flushPromises()
  expect(wrapper.get('.filename').text()).toBe('mine.wav')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_chrome_cannot_open_sharing_then_prompts_to_focus_and_preserves_selection', async () => {
  // Arrange
  mock_record.mockRejectedValueOnce(new DOMException('Invalid state', 'InvalidStateError'))
  const wrapper = await editor()
  await wrapper.get('[data-time=start]').setValue('00:15')
  // Act
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  // Assert
  expect(wrapper.get('.clip-error').text()).toContain('Bring this Chrome window to the front')
  expect(wrapper.get('[data-time=start]').element).toHaveProperty('value', '00:15')
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeUndefined()
  expect(wrapper.find('.filename').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_playback_is_interrupted_then_stops_recording_and_retains_range', async () => {
  // Arrange
  mock_record.mockReturnValueOnce(new Promise(() => {}))
  const wrapper = await editor()
  await wrapper.get('[data-time=start]').setValue('01:12')
  await wrapper.get('.clip-record').trigger('click')
  const signal = mock_record.mock.calls[0]![2].signal
  // Act
  const failPlayback = mock_create.mock.calls[0]![3]
  failPlayback()
  await flushPromises()
  // Assert
  expect(signal.aborted).toBe(true)
  expect(wrapper.get('[data-time=start]').element).toHaveProperty('value', '01:12')
  expect(wrapper.get('.clip-error').text()).toContain('Unable to play')
  expect(wrapper.find('.filename').exists()).toBe(false)
  wrapper.unmount()
})

test('test_ClipEditor_when_video_is_clicked_then_preview_and_shortcuts_share_its_position', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const wrapper = await editor()
  const button = wrapper.get('.clip-listen')
  const head = () => wrapper.get('.playhead').attributes('aria-valuenow')
  // Act
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  stub_player.position = 12
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(head()).toBe('12')
  expect(button.attributes('aria-label')).toBe('Pause')
  expect(wrapper.find('.set-start').exists()).toBe(false)
  await button.trigger('keydown', { key: 'ArrowRight' })
  expect(mock_preview).toHaveBeenLastCalledWith(17)
  stub_player.position = 17.1
  await vi.advanceTimersByTimeAsync(40)
  stub_player.state = 'paused'
  await vi.advanceTimersByTimeAsync(40)
  expect(button.attributes('aria-label')).toBe('Play')
  await button.trigger('keydown', { key: 'Home' })
  expect(head()).toBe('0')
  expect(button.attributes('aria-label')).toBe('Play')
  expect(stub_player.seek).toHaveBeenCalledWith(0)
  expect(mock_record).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_range_changes_then_keeps_absolute_time_or_clamps_and_replays', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const wrapper = await editor()
  const listen = () => wrapper.get('.clip-listen').trigger('click')
  const head = () => wrapper.get('.playhead').attributes('aria-valuenow')
  // Act
  await listen()
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  stub_player.position = 0.4
  await vi.advanceTimersByTimeAsync(40)
  await listen()
  await listen()
  // Assert
  expect(mock_preview).toHaveBeenLastCalledWith(0.4)
  await vi.advanceTimersByTimeAsync(40)
  await wrapper.get('[data-time=end]').setValue('00:50')
  expect(head()).toBe('0.4')
  expect(mock_preview).toHaveBeenCalledTimes(2)
  await wrapper.get('[data-time=start]').setValue('00:10')
  expect(mock_preview).toHaveBeenLastCalledWith(10)
  await vi.advanceTimersByTimeAsync(40)
  expect(head()).toBe('10')
  stub_player.position = 10
  await vi.advanceTimersByTimeAsync(40)
  await wrapper.get('.playhead').trigger('keydown', { key: 'ArrowRight' })
  stub_player.position = 15
  await vi.advanceTimersByTimeAsync(40)
  await wrapper.get('[data-time=end]').setValue('00:14')
  expect(head()).toBe('14')
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  await listen()
  expect(mock_preview).toHaveBeenLastCalledWith(10)
  wrapper.unmount()
})

test('test_ClipEditor_when_seeking_paused_then_only_preview_position_changes', async () => {
  // Arrange
  stub_player.duration = 12.7
  const wrapper = await editor()
  const head = wrapper.get('.playhead')
  // Act
  await head.trigger('keydown', { key: 'ArrowLeft' })
  expect(head.attributes('aria-valuenow')).toBe('0')
  await head.trigger('keydown', { key: 'ArrowRight' })
  // Assert
  expect(head.attributes('aria-valuenow')).toBe('5')
  expect(mock_preview).not.toHaveBeenCalled()
  expect(wrapper.get('[data-time=end]').element).toHaveProperty('value', '00:12')
  await wrapper.get('.clip-listen').trigger('click')
  expect(mock_preview).toHaveBeenLastCalledWith(5)
  wrapper.unmount()
})

test('test_ClipEditor_when_typing_during_preview_then_progress_does_not_overwrite_input', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const wrapper = await editor()
  await wrapper.get('.clip-listen').trigger('click')
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  // Act
  const input = wrapper.get<HTMLInputElement>('[data-time=end]')
  input.element.focus()
  input.element.value = '00:2'
  await input.trigger('input')
  stub_player.position = 0.4
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(input.element.value).toBe('00:2')
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('0.4')
  wrapper.unmount()
})

test('test_ClipEditor_when_native_play_starts_then_applies_pending_seek_and_stops_at_end', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  stub_player.state = 'waiting'
  const wrapper = await editor()
  await wrapper.get('[data-time=start]').setValue('02:00')
  expect(stub_player.seek).not.toHaveBeenCalled()
  expect(mock_preview).not.toHaveBeenCalled()
  // Act
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  expect(mock_preview).toHaveBeenLastCalledWith(120)
  stub_player.position = 120.2
  await vi.advanceTimersByTimeAsync(40)
  stub_player.position = 180.1
  await vi.advanceTimersByTimeAsync(80)
  // Assert
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('180')
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  expect(mock_pause).toHaveBeenCalled()
  expect(mock_record).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_space_is_pressed_then_only_preview_shortcuts_consume_it', async () => {
  // Arrange
  const wrapper = await editor()
  const root = wrapper.element
  document.body.append(root)
  const space = (target: Element, options: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true, ...options })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  // Act & Assert
  try {
    expect(space(document.body)).toBe(true)
    expect(space(document.body, { repeat: true })).toBe(true)
    expect(space(document.body, { isComposing: true })).toBe(false)
    expect(space(document.body, { ctrlKey: true })).toBe(false)
    expect(space(wrapper.get('[data-time=start]').element)).toBe(false)
    expect(space(wrapper.get('.clip-record').element)).toBe(false)
    expect(mock_preview).toHaveBeenCalledOnce()
    expect(mock_pause).not.toHaveBeenCalled()
    expect(space(wrapper.get('[data-side=end]').element)).toBe(true)
    expect(mock_pause).toHaveBeenCalledOnce()
    await wrapper.get('.clip-editor header button:last-child').trigger('click')
    expect(space(document.body)).toBe(false)
  } finally {
    wrapper.unmount()
    root.remove()
  }
})

test('test_ClipEditor_when_metadata_arrives_after_play_then_keeps_playing_and_unlocks_recording', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  stub_player.duration = 0
  stub_player.state = 'waiting'
  const wrapper = await editor()
  expect(wrapper.find('.clip-record:enabled').exists()).toBe(false)
  // Act
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
  stub_player.duration = 25
  stub_player.state = 'playing'
  stub_player.position = .2
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(mock_preview).toHaveBeenCalled()
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('0.2')
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeUndefined()
  expect(mock_pause).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_recording_then_ignores_playback_and_keyboard_until_cancel', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  mock_record.mockReturnValueOnce(new Promise(() => {}))
  const wrapper = await editor()
  await wrapper.get('.clip-record').trigger('click')
  // Act
  stub_player.state = 'playing'
  stub_player.position = 62
  mock_record.mock.calls[0]![2].progress(22)
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
  await wrapper.get('.clip-editor').trigger('keydown', { key: 'ArrowRight' })
  await wrapper.get('.clip-editor').trigger('keydown', { key: 'ArrowDown' })
  await vi.advanceTimersByTimeAsync(80)
  // Assert
  expect(stub_player.volume).toBe(100)
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('22')
  expect(mock_preview).not.toHaveBeenCalled()
  expect(wrapper.find('.clip-stop').exists()).toBe(false)
  expect(mock_pause).toHaveBeenCalledTimes(1)
  expect(wrapper.get('[data-time=start]').attributes('disabled')).toBeDefined()
  await wrapper.get('.clip-cancel').trigger('click')
  wrapper.unmount()
})

test('test_ClipEditor_when_recording_then_holds_the_button_down_and_asks_to_share_only_until_it_starts', async () => {
  // Arrange
  mock_record.mockReturnValueOnce(new Promise(() => {}))
  const wrapper = await editor()
  const record = wrapper.get<HTMLButtonElement>('.clip-record')

  // Act
  await record.trigger('click')
  const waiting = wrapper.get('.clip-buttons').text()
  mock_record.mock.calls[0]![2].progress(22)
  await flushPromises()
  await record.trigger('click')

  // Assert
  expect(waiting).toContain('Share this tab with audio')
  expect(wrapper.get('.clip-buttons').text()).toBe('00:22 / 01:00Cancel recording')
  expect(wrapper.get('.clip-editor h2').classes()).toContain('unseen')
  expect(record.attributes()).toMatchObject({ 'aria-pressed': 'true', 'aria-disabled': 'true' })
  expect(mock_record).toHaveBeenCalledOnce()
  // The button keeps the focus, so Escape still cancels.
  await record.trigger('keydown', { key: 'Escape' })
  expect(record.attributes('aria-pressed')).toBe('false')
  expect(wrapper.get('.clip-editor h2').classes()).not.toContain('unseen')
  wrapper.unmount()
})

test('test_ClipEditor_when_video_pauses_during_seek_then_play_button_recovers_without_timeout', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const wrapper = await editor()
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  // Act
  await wrapper.get('.clip-listen').trigger('keydown', { key: 'ArrowRight' })
  stub_player.position = 5
  stub_player.state = 'paused'
  mock_create.mock.calls[0]![4]('paused')
  await flushPromises()
  // Assert
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('5')
  expect(wrapper.find('.clip-error').exists()).toBe(false)
  wrapper.unmount()
})

test('test_ClipEditor_when_pause_is_delayed_then_retries_after_one_second', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const wrapper = await editor()
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  // Act
  await wrapper.get('.clip-listen').trigger('click')
  await vi.advanceTimersByTimeAsync(1000)
  expect(mock_pause).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(mock_pause).toHaveBeenCalledTimes(2)
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  wrapper.unmount()
})

test('test_ClipEditor_when_seek_times_out_then_pauses_after_ten_seconds', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const wrapper = await editor()
  stub_player.state = 'playing'
  await vi.advanceTimersByTimeAsync(40)
  // Act
  await wrapper.get('.playhead').trigger('keydown', { key: 'ArrowRight' })
  await vi.advanceTimersByTimeAsync(10000)
  expect(mock_pause).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(wrapper.get('.clip-error').text()).toContain('Unable to play')
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  wrapper.unmount()
})

test('test_ClipEditor_when_stopped_mid_seek_then_keeps_start_and_ignores_old_position', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const wrapper = await editor()
  await wrapper.get('[data-time=start]').setValue('01:55')
  const stop = wrapper.get('.clip-stop')
  expect(stop.attributes('disabled')).toBeDefined()
  await wrapper.get('.clip-listen').trigger('click')
  stub_player.state = 'playing'
  stub_player.position = 131
  await wrapper.get('.clip-listen').trigger('keydown', { key: 'ArrowRight' })
  // Act
  await stop.trigger('click')
  await vi.advanceTimersByTimeAsync(40)
  stub_player.state = 'paused'
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(stub_player.seek).toHaveBeenLastCalledWith(115)
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('115')
  expect(stop.attributes('disabled')).toBeDefined()
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  expect(wrapper.get('[data-time=end]').element).toHaveProperty('value', '02:55')
  wrapper.unmount()
})

test.each(['.clip-stop', '.clip-listen'])('test_ClipEditor_when_%s_is_pressed_before_the_video_starts_then_it_stays_stopped', async control => {
  // Arrange
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const wrapper = await editor()
  await wrapper.get('.clip-listen').trigger('click')
  stub_player.state = 'buffering'
  await vi.advanceTimersByTimeAsync(40)

  // Act: YouTube can miss a pause that arrives before the video has started.
  await wrapper.get(control).trigger('click')
  await vi.advanceTimersByTimeAsync(200)
  const before = mock_pause.mock.calls.length
  stub_player.state = 'playing'
  mock_create.mock.calls[0]![4]('playing')
  const after = mock_pause.mock.calls.length
  await vi.advanceTimersByTimeAsync(80)

  // Assert
  expect(before).toBe(1)
  expect(after).toBe(2)
  expect(mock_preview).toHaveBeenCalledOnce()
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  wrapper.unmount()
})

test('test_ClipEditor_when_stopped_while_a_paused_seek_is_loading_then_shows_the_start_frame', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const wrapper = await editor()
  await wrapper.get('.playhead').trigger('keydown', { key: 'ArrowRight' })
  stub_player.state = 'buffering'
  await vi.advanceTimersByTimeAsync(40)

  // Act
  await wrapper.get('.clip-stop').trigger('click')
  Object.assign(stub_player, { state: 'paused', position: 5 })
  await vi.advanceTimersByTimeAsync(40)

  // Assert
  expect(stub_player.seek.mock.calls).toEqual([[5], [0]])
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('0')
  wrapper.unmount()
})

test('test_ClipEditor_when_the_video_ends_then_brings_its_last_frame_back_in_silence', async () => {
  // Arrange
  const { wrapper, report, head } = await dragFixture()
  await wrapper.get('[data-time=start]').setValue('03:30')
  await wrapper.get('[data-time=end]').setValue('03:40')
  await wrapper.get('.clip-listen').trigger('click')
  await report('playing', 210)
  await vi.advanceTimersByTimeAsync(40)

  // Act: the end screen of YouTube covers the video.
  await report('ended', 220)
  await vi.advanceTimersByTimeAsync(120)
  const loading = { frames: stub_player.reloadFrame.mock.calls.slice(), muted: stub_player.muted }
  await report('playing', 219.1)
  await report('paused', 219.1)
  await vi.advanceTimersByTimeAsync(40)
  stub_player.position = 219.9
  await vi.advanceTimersByTimeAsync(40)

  // Assert: it plays for a moment while it loads, so it starts early enough not to end again.
  expect(loading).toEqual({ frames: [[219]], muted: true })
  expect(stub_player.reloadFrame).toHaveBeenCalledOnce()
  expect(stub_player.seek).toHaveBeenLastCalledWith(219.9)
  expect(stub_player.muted).toBe(false)
  expect(head()).toBe('220')
  expect(wrapper.find('.clip-error').exists()).toBe(false)
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_ClipEditor_when_recording_fails_at_the_end_then_brings_the_video_back_and_can_record_again', async () => {
  // Arrange
  const take = Promise.withResolvers<File>()
  mock_record.mockReturnValueOnce(take.promise).mockReturnValueOnce(new Promise(() => {}))
  const { wrapper, report } = await dragFixture()
  await wrapper.get('.clip-record').trigger('click')

  // Act
  stub_player.state = 'ended'
  take.reject(new Error('silent'))
  await flushPromises()
  await vi.advanceTimersByTimeAsync(120)
  const frames = stub_player.reloadFrame.mock.calls.slice()
  await report('playing', 0)
  await report('paused', 0)
  await vi.advanceTimersByTimeAsync(80)
  await wrapper.get('.clip-record').trigger('click')

  // Assert
  expect(frames).toEqual([[0]])
  expect(mock_record).toHaveBeenCalledTimes(2)
  wrapper.unmount()
})

test('test_ClipEditor_when_adjusting_volume_then_only_changes_preview_and_restores_duration', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const wrapper = await editor()
  stub_player.volume = 8
  // Act
  await wrapper.get('[data-side=end]').trigger('keydown', { key: 'ArrowDown', shiftKey: true })
  expect(stub_player.volume).toBe(3)
  await wrapper.get('.move').trigger('keydown', { key: 'ArrowDown' })
  expect(stub_player.volume).toBe(0)
  await wrapper.get('[data-time=start]').trigger('keydown', { key: 'ArrowUp' })
  await wrapper.get('.playhead').trigger('keydown', { key: 'ArrowUp' })
  await wrapper.get('.clip-listen').trigger('keydown', { key: 'ArrowUp', metaKey: true })
  // Assert
  expect(wrapper.get('output').text()).toBe('Volume 10%')
  expect(stub_player.volume).toBe(10)
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('0')
  expect(wrapper.get('[data-side=end]').attributes('aria-valuenow')).toBe('60')
  expect(mock_preview).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1200)
  expect(wrapper.get('output').text()).toBe('60 s')
  wrapper.unmount()
})

test('test_ClipEditor_when_reopening_recorded_clip_then_restores_preview_volume', async () => {
  // Arrange
  mock_record.mockResolvedValueOnce(new File([new Uint8Array(buildAudioWavFixture(3))], 'Song.wav', { type: 'audio/wav' }))
  const wrapper = await editor()
  // Act
  await wrapper.get('.clip-listen').trigger('keydown', { key: 'ArrowDown' })
  await wrapper.get('.clip-record').trigger('click')
  await flushPromises()
  stub_player.volume = 100
  await wrapper.get('.reselect-clip').trigger('click')
  await flushPromises()
  // Assert
  expect(stub_player.volume).toBe(95)
  expect(mock_preview).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_adjusting_by_keyboard_then_only_moves_the_focused_control', async () => {
  // Arrange
  const wrapper = await editor()
  const head = wrapper.get('.playhead')
  const move = wrapper.get('.move')
  const end = wrapper.get('[data-side=end]')
  // Act
  await move.trigger('keydown', { key: 'ArrowRight' })
  await end.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
  await head.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
  await move.trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
  await wrapper.get('[data-time=end]').trigger('keydown', { key: 'Home' })
  // Assert
  expect(wrapper.get('[data-side=start]').attributes('aria-valuenow')).toBe('5')
  expect(end.attributes('aria-valuenow')).toBe('64')
  expect(head.attributes('aria-valuenow')).toBe('6')
  expect(mock_preview).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_iframe_changes_playback_then_restores_focus_without_stealing_from_inputs', async () => {
  // Arrange
  const wrapper = await editor()
  const container = wrapper.element
  document.body.append(container)
  const frame = document.createElement('iframe')
  wrapper.get('.player-host').element.append(frame)
  const notify = mock_create.mock.calls[0]![4]
  // Act
  frame.focus()
  notify('buffering')
  expect(document.activeElement).toBe(frame)
  notify('playing')
  // Assert
  expect(document.activeElement).toBe(wrapper.get('.clip-listen').element)
  const end = wrapper.get<HTMLInputElement>('[data-time=end]').element
  end.focus()
  notify('paused')
  expect(document.activeElement).toBe(end)
  wrapper.unmount()
  container.remove()
})

async function dragFixture() {
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const wrapper = await editor()
  const timeline = wrapper.get<HTMLElement>('.timeline')
  const track = timeline.element
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 220, 38))
  track.setPointerCapture = vi.fn()
  track.hasPointerCapture = () => false
  const pointer = (clientX: number) => ({ pointerId: 3, button: 0, isPrimary: true, clientX })
  const report = async (state: string, position: number) => {
    Object.assign(stub_player, { state, position })
    mock_create.mock.calls[0]![4](state)
    await flushPromises()
  }
  return {
    wrapper, report,
    down: (selector: string, x: number) => wrapper.get(selector).trigger('pointerdown', pointer(x)),
    move: (x: number) => timeline.trigger('pointermove', pointer(x)),
    up: (x: number) => timeline.trigger('pointerup', pointer(x)),
    head: () => wrapper.get('.playhead').attributes('aria-valuenow'),
  }
}

test.each([
  // One pixel is one second here. The clip runs from 0 to its longest length, 60 seconds.
  { side: 'end', from: 60, inside: 40, beyond: 70, moved: ['0', '40'] },
  { side: 'start', from: 0, inside: 20, beyond: -10, moved: ['20', '60'] },
])('test_ClipEditor_when_an_end_is_dragged_past_its_limit_then_only_that_end_reacts_and_stops_there ($side)', async ({ side, from, inside, beyond, moved }) => {
  // Arrange
  const { wrapper, down, move, up } = await dragFixture()
  const at = async (x: number) => {
    await move(x)
    const { 'data-drag': marked, 'data-past': past } = wrapper.get('.timeline').attributes()
    return { marked, past, range: ['start', 'end'].map(end => wrapper.get(`[data-side=${end}]`).attributes('aria-valuenow')) }
  }

  // Act
  await down(`[data-side=${side}]`, from)
  const seen = [await at(inside), await at(beyond), await at(inside)]
  await up(inside)

  // Assert
  const reacts = (range: string[]) => ({ marked: side, past: undefined, range })
  expect(seen).toEqual([reacts(moved), reacts(['0', '60']), reacts(moved)])
  expect(wrapper.get('.timeline').attributes('data-drag')).toBeUndefined()
  wrapper.unmount()
})

test('test_ClipEditor_when_dragging_inside_selection_then_only_moves_range_after_threshold', async () => {
  // Arrange
  const { wrapper, down, move, up, head } = await dragFixture()
  // Act & Assert
  await down('.selected', 20)
  await up(23)
  expect(head()).toBe('20')
  await wrapper.get('.clip-listen').trigger('click')
  await down('.selected', 20)
  expect(mock_pause).not.toHaveBeenCalled()
  await move(24)
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(wrapper.get('.timeline').attributes('data-drag')).toBe('move')
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
  expect(head()).toBe('4')
  await up(50)
  expect(wrapper.get('[data-side=end]').attributes('aria-valuenow')).toBe('90')
  expect(head()).toBe('30')
  expect(mock_preview.mock.calls).toEqual([[20]])
  wrapper.unmount()
})

test('test_ClipEditor_when_drag_is_released_before_pause_arrives_then_shows_only_committed_start', async () => {
  // Arrange
  const { wrapper, report, down, move, up, head } = await dragFixture()
  await report('playing', 0)
  await report('playing', 3)
  // Act
  await down('.move', 20)
  await move(66)
  await vi.advanceTimersByTimeAsync(80)
  expect(head()).toBe('46')
  expect(stub_player.seek).not.toHaveBeenCalled()
  await up(70)
  await report('paused', 3)
  await vi.advanceTimersByTimeAsync(40)
  await report('paused', 50)
  // Assert
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(stub_player.seek.mock.calls).toEqual([[50]])
  expect(mock_preview).not.toHaveBeenCalled()
  expect(head()).toBe('50')
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Play')
  wrapper.unmount()
})

test('test_ClipEditor_when_trimming_before_first_play_then_mutes_until_paused_and_restarts_at_start', async () => {
  // Arrange
  const { wrapper, report, down, move, up, head } = await dragFixture()
  Object.assign(stub_player, { state: 'waiting', volume: 35 })
  // Act & Assert
  await down('[data-side=end]', 60)
  await move(43)
  expect(head()).toBe('43')
  expect(stub_player.muted).toBe(true)
  await vi.advanceTimersByTimeAsync(80)
  expect(stub_player.seek.mock.calls).toEqual([[43]])
  await report('buffering', 43)
  await up(43)
  await report('playing', 43.01)
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(stub_player.muted).toBe(true)
  await report('paused', 43.02)
  await vi.advanceTimersByTimeAsync(80)
  expect(stub_player.muted).toBe(false)
  expect(stub_player.volume).toBe(35)
  expect(head()).toBe('43')
  expect(mock_preview).not.toHaveBeenCalled()
  await wrapper.get('.clip-listen').trigger('click')
  expect(mock_preview.mock.calls).toEqual([[0]])
  wrapper.unmount()
})

test('test_ClipEditor_when_dragging_during_buffering_then_only_seeks_latest_frame_and_preserves_mute', async () => {
  // Arrange
  const { wrapper, report, down, move, up, head } = await dragFixture()
  stub_player.muted = true
  // Act & Assert
  await down('[data-side=end]', 60)
  await move(35)
  await vi.advanceTimersByTimeAsync(40)
  await report('buffering', 35)
  await move(51)
  await move(44)
  await up(44)
  await down('[data-side=start]', 0)
  await move(12)
  await vi.advanceTimersByTimeAsync(120)
  expect(stub_player.seek.mock.calls).toEqual([[35]])
  expect(head()).toBe('12')
  await report('paused', 35)
  await vi.advanceTimersByTimeAsync(40)
  expect(stub_player.seek.mock.calls).toEqual([[35], [12]])
  stub_player.position = 12 // A paused seek may not fire another state change.
  await vi.advanceTimersByTimeAsync(80)
  await up(12)
  expect(stub_player.muted).toBe(true)
  expect(mock_preview).not.toHaveBeenCalled()
  expect(head()).toBe('12')
  await report('playing', 12)
  expect(wrapper.get('.clip-listen').attributes('aria-label')).toBe('Pause')
  wrapper.unmount()
})

test('test_ClipEditor_when_cancelled_while_previewing_an_edge_then_restores_the_paused_frame', async () => {
  // Arrange
  const { wrapper, down, move, head } = await dragFixture()
  await down('[data-side=end]', 60)
  await move(42)
  await vi.advanceTimersByTimeAsync(40)
  stub_player.position = 42
  // Act
  await wrapper.get('.timeline').trigger('pointercancel', { pointerId: 3 })
  await vi.advanceTimersByTimeAsync(80)
  // Assert
  expect(stub_player.seek.mock.calls).toEqual([[42], [0]])
  expect(head()).toBe('0')
  expect(wrapper.get('[data-side=end]').attributes('aria-valuenow')).toBe('60')
  expect(mock_preview).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_precise_duration_arrives_then_trims_to_the_last_complete_second', async () => {
  // Arrange
  const { wrapper, report, down, move, up, head } = await dragFixture()
  await wrapper.get('[data-time=start]').setValue('03:00')
  await wrapper.get('[data-time=end]').setValue('03:30')
  // Act
  await down('[data-side=end]', 210)
  await move(220)
  stub_player.duration = 219.601
  await report('paused', 160)
  await vi.advanceTimersByTimeAsync(40)
  await up(220)
  await report('paused', 219)
  // Assert
  expect(wrapper.get('[data-side=end]').attributes('aria-valuenow')).toBe('219')
  expect(head()).toBe('219')
  expect(stub_player.seek).toHaveBeenLastCalledWith(219)
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_ClipEditor_when_dragging_before_mute_is_confirmed_then_waits_for_silence', async () => {
  // Arrange
  const { wrapper, down, move, up } = await dragFixture()
  stub_player.state = 'waiting'
  // Act & Assert
  await down('[data-side=end]', 60)
  await move(42)
  stub_player.muted = false
  await up(42)
  await vi.advanceTimersByTimeAsync(240)
  expect(stub_player.seek).not.toHaveBeenCalled()
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeDefined()
  stub_player.muted = true
  await vi.advanceTimersByTimeAsync(40)
  expect(stub_player.seek.mock.calls).toEqual([[42]])
  wrapper.unmount()
})

test('test_ClipEditor_when_an_intermediate_seek_is_skipped_then_uses_the_final_paused_frame', async () => {
  // Arrange
  const { wrapper, down, move, up, head } = await dragFixture()
  await down('[data-side=end]', 60)
  await move(42)
  await vi.advanceTimersByTimeAsync(40)
  // Act
  await move(40)
  await up(40)
  await vi.advanceTimersByTimeAsync(80)
  stub_player.position = 40
  await vi.advanceTimersByTimeAsync(40)
  // Assert
  expect(stub_player.seek.mock.calls).toEqual([[42], [40]])
  expect(stub_player.muted).toBe(false)
  expect(head()).toBe('40')
  expect(mock_preview).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_ClipEditor_when_capture_is_lost_then_discards_the_draft_and_restores_playback', async () => {
  // Arrange
  const { wrapper, down, move, head, report } = await dragFixture()
  await report('playing', 0)
  await report('playing', 17)
  await down('[data-side=start]', 0)
  await move(30)
  await report('paused', 17)
  // Act
  await wrapper.get('.timeline').trigger('lostpointercapture', { pointerId: 3 })
  // Assert
  expect(wrapper.get('[data-side=start]').attributes('aria-valuenow')).toBe('0')
  expect(head()).toBe('17')
  expect(mock_preview.mock.calls).toEqual([[17]])
  expect(stub_player.muted).toBe(false)
  wrapper.unmount()
})

test('test_ClipEditor_when_the_final_seek_is_ignored_then_retries_once_only_while_paused', async () => {
  // Arrange
  const { wrapper, down, move, up, report } = await dragFixture()
  await down('[data-side=end]', 60)
  await move(46)
  await vi.advanceTimersByTimeAsync(40)
  await report('paused', 46)
  // Act & Assert
  await up(40)
  await report('buffering', 46)
  await vi.advanceTimersByTimeAsync(1200)
  expect(stub_player.seek.mock.calls).toEqual([[46], [40]])
  expect(stub_player.reloadFrame).not.toHaveBeenCalled()
  await report('paused', 46)
  await vi.advanceTimersByTimeAsync(2000)
  expect(stub_player.reloadFrame.mock.calls).toEqual([[40]])
  expect(stub_player.seek.mock.calls).toEqual([[46], [40]])
  await report('playing', 40.01)
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(stub_player.muted).toBe(true)
  await report('paused', 40.02)
  expect(stub_player.muted).toBe(false)
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_ClipEditor_when_dragging_after_the_recording_end_then_restores_a_paused_frame', async () => {
  // Arrange
  const { wrapper, down, up, head, report } = await dragFixture()
  stub_player.state = 'ended'
  // Act
  await down('[data-side=end]', 60)
  await up(54)
  await vi.advanceTimersByTimeAsync(120)
  // Assert
  expect(stub_player.reloadFrame.mock.calls).toEqual([[54]])
  expect(stub_player.muted).toBe(true)
  await report('playing', 54)
  await report('paused', 54.02)
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(head()).toBe('54')
  expect(stub_player.muted).toBe(false)
  expect(wrapper.get('.clip-record').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_ClipEditor_when_home_during_playback_then_restarts_selection_without_stopping', async () => {
  // Arrange
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const wrapper = await editor()
  await wrapper.get('[data-time=start]').setValue('01:55')
  const listen = wrapper.get('.clip-listen')
  const stop = wrapper.get('.clip-stop')
  await listen.trigger('click')
  stub_player.state = 'playing'
  stub_player.position = 115
  await vi.advanceTimersByTimeAsync(40)
  stub_player.position = 131
  await vi.advanceTimersByTimeAsync(40)
  // Act
  await listen.trigger('keydown', { key: 'Home' })
  // Assert
  expect(mock_preview.mock.calls).toEqual([[115], [115]])
  expect(mock_pause).not.toHaveBeenCalled()
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('115')
  expect(listen.attributes('aria-label')).toBe('Pause')
  expect(stop.attributes('aria-keyshortcuts')).toBeUndefined()
  expect(stop.attributes('aria-description')).toBe('Stop and return to the start of the selection')
  stub_player.position = 115.5
  await vi.advanceTimersByTimeAsync(40)
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('115.5')
  await stop.trigger('click')
  expect(mock_pause).toHaveBeenCalledOnce()
  expect(listen.attributes('aria-label')).toBe('Play')
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('115')
  wrapper.unmount()
})

test('test_ClipEditor_when_time_is_typed_with_a_point_then_reads_minutes_and_seconds', async () => {
  // Arrange
  const wrapper = await editor()
  const start = wrapper.get<HTMLInputElement>('[data-time=start]')
  // Act
  await start.setValue('1.30')
  // Assert
  expect(start.element.value).toBe('01:30')
  expect(start.attributes('inputmode')).toBe('decimal')
  await start.setValue('1.65')
  expect(start.element.value).toBe('01:30')
  await start.setValue('1:32')
  expect(start.element.value).toBe('01:32')
  await start.setValue('1,30')
  expect(start.element.value).toBe('01:30')
  wrapper.unmount()
})

test('test_ClipEditor_when_a_typed_start_is_near_the_end_then_keeps_that_start_and_shortens_only_the_tail', async () => {
  // Arrange
  stub_player.duration = 104
  const wrapper = await editor()
  const start = wrapper.get<HTMLInputElement>('[data-time=start]')
  const end = wrapper.get<HTMLInputElement>('[data-time=end]')
  expect([start.element.value, end.element.value]).toEqual(['00:00', '01:00'])
  // Act
  await start.setValue('1.30')
  // Assert
  expect([start.element.value, end.element.value]).toEqual(['01:30', '01:44'])
  expect(wrapper.get('.playhead').attributes('aria-valuenow')).toBe('90')
  await start.setValue('1:44')
  expect([start.element.value, end.element.value]).toEqual(['01:43', '01:44'])
  wrapper.unmount()
})

test.each([
  ['start', '1.30', '01:30', '02:30'],
  ['end', '0.45', '00:00', '00:45'],
])('test_ClipEditor_when_rotating_while_typing_%s_then_keeps_the_text_until_committed', async (side, text, start, end) => {
  // Arrange
  let resize!: (width: number) => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(node: Element) {
      if (node.matches('.timeline')) {
        resize = width => this.callback([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
    }
    disconnect() {}
    unobserve() {}
  })
  try {
    const wrapper = await editor()
    const field = wrapper.get<HTMLInputElement>('[data-time=' + side + ']')
    await field.trigger('focus')
    field.element.value = text
    await field.trigger('input')

    // Act
    for (const width of [920, 255]) {
      resize(width)
      await flushPromises()
      expect(field.element.value).toBe(text)
    }
    await field.trigger('change')

    // Assert
    expect(wrapper.get<HTMLInputElement>('[data-time=start]').element.value).toBe(start)
    expect(wrapper.get<HTMLInputElement>('[data-time=end]').element.value).toBe(end)
  } finally {
    vi.unstubAllGlobals()
  }
})
