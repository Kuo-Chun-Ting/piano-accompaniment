import { afterEach, expect, test, vi } from 'vitest'
import { createPlayer } from '../../../shared/clip/player'

afterEach(() => vi.unstubAllGlobals())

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
