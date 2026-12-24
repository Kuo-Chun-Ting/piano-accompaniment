import { afterEach, expect, test, vi } from 'vitest'
import { createPlayer, type ClipPlayer } from '../../../shared/clip/player'

afterEach(() => vi.unstubAllGlobals())

test.each([
  { request: 'preview', ask: (player: ClipPlayer) => player.preview(4) },
  { request: 'reloadFrame', ask: (player: ClipPlayer) => player.reloadFrame(4) },
  { request: 'play', ask: (player: ClipPlayer) => void player.play({ start: 4, end: 9 }) },
])('test_createPlayer_when_playback_is_asked_for_before_the_video_starts_then_state_is_buffering ($request)', async ({ ask }) => {
  // Arrange
  const UNSTARTED = -1
  class StubPlayer {
    getPlayerState = () => UNSTARTED
    seekTo = () => {}
    playVideo = () => {}
    loadVideoById = () => {}
    constructor(_node: HTMLElement, options: { events: { onReady: () => void } }) {
      queueMicrotask(options.events.onReady)
    }
  }
  vi.stubGlobal('document', { createElement: () => ({}) })
  vi.stubGlobal('window', { YT: { Player: StubPlayer } })
  vi.stubGlobal('location', { origin: 'https://studio.test' })
  const host = { replaceChildren() {} } as unknown as HTMLElement
  const player = await createPlayer(host, 'abc123_Z-y0', new AbortController().signal, () => {}, () => {})
  const untouched = player.state

  // Act
  ask(player)

  // Assert
  expect(untouched).toBe('waiting')
  expect(player.state).toBe('buffering')
})

test('test_createPlayer_when_the_video_breaks_then_the_next_preview_loads_it_again_once', async () => {
  // Arrange
  const HTML5_ERROR = 5
  const mock_load = vi.fn()
  const mock_resume = vi.fn()
  const mock_failure = vi.fn()
  let events!: { onReady: () => void, onError: (event: { data: number }) => void, onStateChange: (event: { data: number }) => void }
  class StubPlayer {
    getPlayerState = () => -1
    seekTo = () => {}
    playVideo = mock_resume
    loadVideoById = mock_load
    constructor(_node: HTMLElement, options: { events: typeof events }) {
      events = options.events
      queueMicrotask(events.onReady)
    }
  }
  vi.stubGlobal('document', { createElement: () => ({}) })
  vi.stubGlobal('window', { YT: { Player: StubPlayer } })
  vi.stubGlobal('location', { origin: 'https://studio.test' })
  const host = { replaceChildren() {} } as unknown as HTMLElement
  const player = await createPlayer(host, 'abc123_Z-y0', new AbortController().signal, mock_failure, () => {})
  player.preview(4)

  // Act
  events.onError({ data: HTML5_ERROR })
  const broken = player.state
  player.preview(7)
  const loading = player.state
  events.onStateChange({ data: 1 })
  player.preview(9)

  // Assert
  expect(mock_failure).toHaveBeenCalledOnce()
  expect({ broken, loading }).toEqual({ broken: 'waiting', loading: 'buffering' })
  expect(mock_load.mock.calls).toEqual([[{ videoId: 'abc123_Z-y0', startSeconds: 7 }]])
  expect(mock_resume).toHaveBeenCalledTimes(2)
})

const UNSTARTED = -1, PLAYING = 1, PAUSED = 2, BUFFERING = 3
/** `report` passes on states in the order that YouTube was seen to send them. */
async function connectPlayer() {
  const mock_load = vi.fn(), mock_resume = vi.fn(), mock_seek = vi.fn()
  let report!: (...states: number[]) => void
  class StubPlayer {
    state = 5
    getPlayerState = () => this.state
    seekTo = mock_seek
    playVideo = mock_resume
    loadVideoById = mock_load
    pauseVideo = () => {}
    constructor(_node: HTMLElement, { events }:{ events: { onReady: () => void, onStateChange: (event: { data: number }) => void } }) {
      report = (...states) => {
        for (const data of states) {
          this.state = data
          events.onStateChange({ data })
        }
      }
      queueMicrotask(events.onReady)
    }
  }
  vi.stubGlobal('document', { createElement: () => ({}) })
  vi.stubGlobal('window', { YT: { Player: StubPlayer } })
  vi.stubGlobal('location', { origin: 'https://studio.test' })
  const host = { replaceChildren() {} } as unknown as HTMLElement
  const player = await createPlayer(host, 'abc123_Z-y0', new AbortController().signal, () => {}, () => {})
  return { player, report, mock_load, mock_resume, mock_seek }
}

test.each([
  // The video data can also stop by itself. Then it may still arrive, so the player does not count as stopped.
  { condition: 'paused_then_preview', paused: true, stopped: 'waiting', ask: (player: ClipPlayer) => player.preview(7) },
  { condition: 'paused_then_seek', paused: true, stopped: 'waiting', ask: (player: ClipPlayer) => player.seek(7) },
  { condition: 'data_lost_then_preview', paused: false, stopped: 'buffering', ask: (player: ClipPlayer) => player.preview(7) },
])('test_createPlayer_when_loading_ends_early_then_the_next_request_loads_the_video_again ($condition)', async ({ paused, stopped, ask }) => {
  // Arrange
  const { player, report, mock_load } = await connectPlayer()
  player.preview(4)
  report(UNSTARTED, BUFFERING)
  if (paused) player.pause()
  const loading = player.state

  // Act
  report(UNSTARTED)
  const ended = player.state
  ask(player)

  // Assert
  expect({ loading, ended, again: player.state }).toEqual({ loading: 'buffering', ended: stopped, again: 'buffering' })
  expect(mock_load.mock.calls).toEqual([[{ videoId: 'abc123_Z-y0', startSeconds: 7 }]])
})

test('test_createPlayer_when_a_new_load_replaces_a_slow_one_then_does_not_count_as_ended', async () => {
  // Arrange
  const { player, report, mock_load, mock_resume } = await connectPlayer()
  await player.play({ start: 0, end: 10 })
  report(UNSTARTED, BUFFERING)

  // Act: a recording is cancelled and started again at once.
  player.pause()
  await player.play({ start: 0, end: 10 })
  report(UNSTARTED, BUFFERING)
  player.preview(2)

  // Assert
  expect(player.state).toBe('buffering')
  expect(mock_load).toHaveBeenCalledTimes(2)
  expect(mock_resume).toHaveBeenCalledOnce()
})

test('test_createPlayer_when_the_video_plays_normally_then_never_loads_it_again', async () => {
  // Arrange
  const { player, report, mock_load, mock_resume, mock_seek } = await connectPlayer()

  // Act
  player.preview(0)
  report(UNSTARTED, BUFFERING, UNSTARTED)
  const loading = player.state
  report(PLAYING, BUFFERING, PLAYING, PAUSED)
  player.seek(12)
  player.preview(12)

  // Assert
  expect(loading).toBe('buffering')
  expect(mock_load).not.toHaveBeenCalled()
  expect(mock_resume).toHaveBeenCalledTimes(2)
  expect(mock_seek.mock.calls).toEqual([[0, true], [12, true], [12, true]])
})

test('test_createPlayer_when_range_changes_then_requests_both_boundaries_every_time', async () => {
  // Arrange
  const id = 'abc123_Z-y0'
  const mock_seek = vi.fn()
  const mock_resume = vi.fn()
  const mock_load = vi.fn()
  const mock_destroy = vi.fn()
  const mock_failure = vi.fn()
  const mock_volume = vi.fn()
  const mock_mute = vi.fn()
  const mock_unmute = vi.fn()
  const mock_change = vi.fn()
  const mock_options = vi.fn()
  class StubPlayer {
    getVolume = () => 23
    isMuted = () => true
    setVolume = mock_volume
    mute = mock_mute
    unMute = mock_unmute
    constructor(_node: HTMLElement, options: { events: { onReady: () => void } }) {
      mock_options(options)
      queueMicrotask(options.events.onReady)
    }
    getVideoUrl = () => 'https://youtu.be/' + id
    seekTo = mock_seek
    playVideo = mock_resume
    loadVideoById = mock_load
    destroy = mock_destroy
  }
  vi.stubGlobal('document', { createElement: () => ({}) })
  vi.stubGlobal('window', { YT: { Player: StubPlayer } })
  vi.stubGlobal('location', { origin: 'https://studio.test' })
  const host = { replaceChildren() {} } as HTMLElement
  const controller = new AbortController()
  const player = await createPlayer(host, id, controller.signal, mock_failure, mock_change)
  // Act
  player.preview(4.2)
  player.reloadFrame(40)
  expect(mock_volume).not.toHaveBeenCalled()
  const options = mock_options.mock.calls[0]![0]
  options.events.onStateChange({ data: 1 })
  options.events.onStateChange({ data: 2 })
  const take = new AbortController()
  player.prepareRecording(take.signal)
  expect(mock_unmute).toHaveBeenCalledOnce()
  expect(mock_volume).toHaveBeenCalledWith(100)
  await player.play({ start: 0, end: 10 })
  await player.play({ start: 72, end: 102 })
  take.abort()
  // Assert
  expect(mock_mute).toHaveBeenCalledOnce()
  expect(mock_volume.mock.calls).toEqual([[100], [23]])
  expect(player.volume).toBe(0)
  player.volume = 5
  expect(mock_volume).toHaveBeenLastCalledWith(5)
  expect(mock_unmute).toHaveBeenCalledTimes(2)
  expect(options.playerVars).toMatchObject({ controls: 0, disablekb: 1 })
  expect(mock_change.mock.calls).toEqual([['playing'], ['paused']])
  expect(mock_seek).toHaveBeenCalledWith(4.2, true)
  expect(mock_resume).toHaveBeenCalledOnce()
  expect(player.valid).toBe(true)
  expect(player.muted).toBe(true)
  player.muted = true
  player.muted = false
  expect(mock_mute).toHaveBeenCalledTimes(2)
  expect(mock_unmute).toHaveBeenCalledTimes(3)
  expect(mock_volume).toHaveBeenCalledTimes(3)
  expect(mock_load.mock.calls).toEqual([
    [{ videoId: id, startSeconds: 40 }],
    [{ videoId: id, startSeconds: 0, endSeconds: 10 }],
    [{ videoId: id, startSeconds: 72, endSeconds: 102 }],
  ])
  controller.abort()
  player.destroy()
  expect(mock_destroy).toHaveBeenCalledOnce()
  expect(mock_failure).not.toHaveBeenCalled()
})
