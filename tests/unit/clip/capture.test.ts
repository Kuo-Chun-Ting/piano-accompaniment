import { expect, test, vi } from 'vitest'
import { captureTab } from '../../../shared/clip/capture'

test.each(['wrong', 'screen', 'silent', 'cancel'])('test_captureTab_when_%s_then_releases_all_tracks_without_playing', async mode => {
  // Arrange
  let handle = ''
  const mock_stop = vi.fn()
  const video = { stop: mock_stop, readyState: 'live', getSettings: () => ({ displaySurface: mode === 'screen' ? 'monitor' : 'browser' }),
    getCaptureHandle: () => ({ handle: mode === 'wrong' ? 'other' : handle }) }
  const tracks = mode === 'silent' ? [] : [{ stop: mock_stop, readyState: 'live' }]
  const stream = { getTracks: () => [video, ...tracks], getVideoTracks: () => [video], getAudioTracks: () => tracks }
  const controller = new AbortController()
  const stub_devices = {
    setCaptureHandleConfig: (config: { handle?: string }) => { handle = config.handle ?? '' },
    getDisplayMedia: async () => {
      if (mode === 'cancel') controller.abort()
      return stream
    },
  }
  vi.stubGlobal('navigator', { mediaDevices: stub_devices })
  vi.stubGlobal('location', { origin: 'https://example.test' })
  // Act & Assert
  try {
    await expect(captureTab(controller.signal)).rejects.toThrow()
    expect(mock_stop).toHaveBeenCalledTimes(1 + tracks.length)
    expect(handle).toBe('')
  } finally { vi.unstubAllGlobals() }
})
