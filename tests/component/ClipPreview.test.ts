// @vitest-environment nuxt
import { afterEach, expect, test, vi } from 'vitest'
import { ref, shallowRef } from 'vue'
import { useClipPreview } from '../../composables/useClipPreview'
import { createPlayer, type ClipPlayer } from '../../shared/clip/player'

const UNSTARTED = -1, PLAYING = 1, PAUSED = 2, BUFFERING = 3

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The preview on top of the real player. Only YouTube itself is replaced. */
async function openPreview() {
  const mock_load = vi.fn(), mock_pause = vi.fn()
  let youtube!: { state: number, position: number, muted: boolean, report: (state: number, position: number) => void }
  class StubPlayer {
    state = 5
    position = 0
    muted = false
    report!: (state: number, position: number) => void
    getPlayerState = () => this.state
    getCurrentTime = () => this.position
    getDuration = () => 278
    isMuted = () => this.muted
    mute = () => { this.muted = true }
    unMute = () => { this.muted = false }
    seekTo = vi.fn()
    playVideo = vi.fn()
    pauseVideo = mock_pause
    loadVideoById = mock_load
    constructor(_node: HTMLElement, { events }: { events: { onReady: () => void, onStateChange: (event: { data: number }) => void } }) {
      this.report = (state, position) => {
        Object.assign(this, { state, position })
        events.onStateChange({ data: state })
      }
      youtube = this
      queueMicrotask(events.onReady)
    }
  }
  vi.stubGlobal('YT', { Player: StubPlayer })
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const player = shallowRef<ClipPlayer>()
  const range = shallowRef({ start: 0, end: 60 })
  const error = ref('')
  const preview = useClipPreview(player, range, error)
  player.value = await createPlayer(document.createElement('div'), 'abc123_Z-y0', new AbortController().signal, () => {}, state => preview.updatePreview(state))
  // The clip editor asks this often.
  setInterval(() => preview.updatePreview(), 40)
  return { preview, youtube, range, error, mock_load, mock_pause }
}

test.each([
  { condition: 'before_youtube_reports_unstarted', late: false },
  // Every first load goes through this. YouTube has nothing more to report after the pause.
  { condition: 'after_youtube_reports_unstarted', late: true },
])('test_useClipPreview_when_stopped_while_loading_then_trimming_shows_the_frame_and_allows_recording ($condition)', async ({ late }) => {
  // Arrange
  const { preview, youtube, range, error, mock_load, mock_pause } = await openPreview()
  preview.listen()
  youtube.report(UNSTARTED, 0)
  youtube.report(BUFFERING, 0)
  if (!late) preview.pause()
  youtube.report(UNSTARTED, 0)
  if (late) preview.pause()
  await vi.advanceTimersByTimeAsync(3000)
  const pauses = mock_pause.mock.calls.length

  // Act
  preview.scrub(20)
  preview.finishScrub({ start: 0, end: 20 })
  await vi.advanceTimersByTimeAsync(80)
  const loading = { frames: mock_load.mock.calls.slice(), muted: youtube.muted }
  youtube.report(BUFFERING, 20)
  youtube.report(UNSTARTED, 20)
  await vi.advanceTimersByTimeAsync(400)
  youtube.report(PLAYING, 20)
  youtube.report(PAUSED, 20)
  await vi.advanceTimersByTimeAsync(80)

  // Assert
  expect(pauses).toBe(1)
  expect(loading).toEqual({ frames: [[{ videoId: 'abc123_Z-y0', startSeconds: 20 }]], muted: true })
  expect({ waiting: preview.framePending.value, muted: youtube.muted, error: error.value, end: range.value.end })
    .toEqual({ waiting: false, muted: false, error: '', end: 20 })
})

test('test_useClipPreview_when_the_video_data_stops_without_an_error_then_play_loads_it_again', async () => {
  // Arrange
  const { preview, youtube, error, mock_load } = await openPreview()
  preview.listen()
  youtube.report(UNSTARTED, 0)
  youtube.report(BUFFERING, 0)
  youtube.report(UNSTARTED, 0)
  await vi.advanceTimersByTimeAsync(10_100)
  const failed = { error: error.value, playing: preview.previewing.value }

  // Act
  preview.listen()
  youtube.report(BUFFERING, 0)
  youtube.report(PLAYING, 0.2)
  await vi.advanceTimersByTimeAsync(80)

  // Assert
  expect(failed).toEqual({ error: 'unavailable', playing: false })
  expect(mock_load).toHaveBeenCalledOnce()
  expect({ error: error.value, playing: preview.previewing.value }).toEqual({ error: '', playing: true })
})
