// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest'
import { trackStudioKeyboard } from '../../shared/salon/studioKeyboard'

let stop: (() => void) | undefined
afterEach(() => {
  stop?.()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('test_trackStudioKeyboard_when_rotated_then_keep_the_field_visible_without_losing_its_value', () => {
  // Arrange
  vi.useFakeTimers()
  const viewport = Object.assign(new EventTarget(), { height: 510, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  vi.stubGlobal('innerHeight', 750)
  const field = document.createElement('input')
  field.type = 'url'
  field.value = 'https://youtu.be/abc'
  document.body.append(field)
  field.focus()
  const reveal = vi.spyOn(field, 'scrollIntoView')
  vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 253, 290, 60))
  stop = trackStudioKeyboard()
  vi.advanceTimersByTime(100)
  expect(reveal).not.toHaveBeenCalled()
  // Act
  Object.assign(viewport, { height: 151, offsetTop: 40 })
  viewport.dispatchEvent(new Event('resize'))
  vi.advanceTimersByTime(100)
  // Assert
  expect(reveal).toHaveBeenCalledOnce()
  expect(document.body.style.getPropertyValue('--studio-height')).toBe('151px')
  expect(document.body.style.getPropertyValue('--studio-top')).toBe('40px')
  // Safari can shift the viewport again after the rotation has finished.
  viewport.offsetTop = 235
  viewport.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(100)
  expect(document.body.style.getPropertyValue('--studio-top')).toBe('235px')
  expect(field.value).toBe('https://youtu.be/abc')
  expect(document.activeElement === field).toBe(true)
  field.blur()
  vi.advanceTimersByTime(100)
  expect(document.body.hasAttribute('data-studio-typing')).toBe(false)
})

test('test_trackStudioKeyboard_when_zoomed_or_resizing_a_slider_then_leave_the_view_alone', () => {
  // Arrange
  vi.useFakeTimers()
  const viewport = Object.assign(new EventTarget(), { height: 230, offsetTop: 25, scale: 2 })
  vi.stubGlobal('visualViewport', viewport)
  vi.stubGlobal('innerHeight', 772)
  const input = document.createElement('input')
  document.body.append(input)
  stop = trackStudioKeyboard()
  // Act
  input.focus()
  vi.advanceTimersByTime(100)
  expect(document.body.hasAttribute('data-studio-typing')).toBe(false)
  input.type = 'range'
  viewport.scale = 1
  viewport.dispatchEvent(new Event('resize'))
  vi.advanceTimersByTime(100)
  // Assert
  expect(document.body.hasAttribute('data-studio-typing')).toBe(false)
})

test('test_trackStudioKeyboard_when_a_half_beat_lyric_has_focus_then_keep_it_above_the_keyboard', () => {
  // Arrange
  vi.useFakeTimers()
  const viewport = Object.assign(new EventTarget(), { height: 220, offsetTop: 8, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  vi.stubGlobal('innerHeight', 667)
  const lyric = document.createElement('span')
  lyric.setAttribute('contenteditable', 'plaintext-only')
  lyric.tabIndex = 0
  lyric.textContent = '冬'
  document.body.append(lyric)
  const reveal = vi.spyOn(lyric, 'scrollIntoView')
  vi.spyOn(lyric, 'getBoundingClientRect').mockReturnValue(new DOMRect(60, 295, 28, 24))
  stop = trackStudioKeyboard()
  // Act
  lyric.focus()
  vi.advanceTimersByTime(100)
  // Assert
  expect(reveal).toHaveBeenCalledOnce()
  expect(lyric.textContent).toBe('冬')
  expect(document.activeElement === lyric).toBe(true)
})
