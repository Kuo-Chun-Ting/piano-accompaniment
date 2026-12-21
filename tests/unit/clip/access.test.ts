import { afterEach, expect, test, vi } from 'vitest'
import { canRecordClip } from '../../../shared/clip/access'

afterEach(() => vi.unstubAllGlobals())

test('test_canRecordClip_when_desktop_chrome_has_capture_support_then_enables_on_any_host', () => {
  // Arrange
  vi.stubGlobal('window', {
    isSecureContext: true, MediaStreamTrack: { prototype: { getCaptureHandle() {} } },
    AudioWorkletNode: class {}, AudioContext: class {},
  })
  const location = { hostname: 'studio.test' }
  vi.stubGlobal('location', location)
  const browser = {
    userAgent: 'Windows NT Chrome/159', maxTouchPoints: 0,
    mediaDevices: { getDisplayMedia() {}, setCaptureHandleConfig() {} },
  }
  vi.stubGlobal('navigator', browser)
  // Act & Assert
  expect(canRecordClip()).toBe(true)
  browser.userAgent = 'Android Chrome/159'
  expect(canRecordClip()).toBe(false)
  browser.userAgent = 'Macintosh Chrome/159'
  browser.maxTouchPoints = 5
  expect(canRecordClip()).toBe(false)
  browser.maxTouchPoints = 0
  expect(canRecordClip()).toBe(true)
  location.hostname = '127.0.0.1'
  expect(canRecordClip()).toBe(true)
  vi.stubGlobal('navigator', { ...browser, mediaDevices: {} })
  expect(canRecordClip()).toBe(false)
})
