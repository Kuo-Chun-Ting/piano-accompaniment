import { expect, test } from 'vitest'
import { clipAt, clipName, parseVideo, resizeClip, moveClip } from '../../../shared/clip/selection'

test('test_parseVideo_when_url_is_pasted_then_only_known_video_routes_are_accepted', () => {
  // Arrange
  const id = 'abc123_Z-y0'
  // Act & Assert
  for (const url of [`https://www.youtube.com/watch?v=${id}&list=123`, `https://youtu.be/${id}?t=56`, `https://m.youtube.com/watch?v=${id}`]) {
    expect(parseVideo(url)).toEqual(id)
  }
  for (const url of ['javascript:bad', 'bad', 'https://youtube.com/watch?v=short', `https://notyoutube.com/watch?v=${id}`,
    `https://youtube.com@evil.io/watch?v=${id}`, `https://youtu.be/${id}/abc`, `https://www.youtube.com/live/${id}`, 'https://youtu.be/clip-check']) {
    expect(parseVideo(url)).toBeUndefined()
  }
})

test('test_parseVideo_when_shared_short_or_embed_then_uses_video_id_only', () => {
  // Arrange
  const id = 'ZYXwvUtSrQ0'
  // Act & Assert
  for (const path of ['shorts/', 'embed/']) {
    expect(parseVideo('https://www.youtube.com/' + path + id + '?si=123')).toBe(id)
    expect(parseVideo('https://example.org/' + path + id)).toBeUndefined()
  }
})

test('test_resizeClip_when_dragged_then_preserves_order_and_caps_duration_at_sixty', () => {
  // Arrange
  const range = { start: 72, end: 102 }
  // Act & Assert
  expect(resizeClip(range, 'end', 150, 180)).toEqual({ start: 72, end: 132 })
  expect(resizeClip(range, 'start', 2, 180).start).toBe(42)
  expect(resizeClip(range, 'start', 103, 180).start).toBe(101)
  expect(moveClip(range, -90, 180)).toEqual({ start: 0, end: 30 })
  expect(moveClip(range, 200, 180)).toEqual({ start: 150, end: 180 })
})

test('test_clipName_when_title_contains_unsafe_characters_then_preserves_range_and_extension', () => {
  // Arrange
  const range = { start: 72, end: 102 }
  // Act
  const name = clipName('a/b\\c\t' + '🎹'.repeat(80), range)
  // Assert
  expect(name.length).toBeLessThanOrEqual(120)
  expect(name).not.toMatch(/[/\\\t]/)
  expect(name.endsWith(' 0112–0142.wav')).toBe(true)
  expect(() => encodeURIComponent(name)).not.toThrow()
})

test('test_clipAt_when_using_video_position_then_preserves_length_or_stops_at_video_end', () => {
  // Arrange
  const duration = 220
  // Act & Assert
  expect(clipAt(0, 32)).toEqual({ start: 0, end: 32 })
  expect(clipAt(137.9, duration)).toEqual({ start: 137, end: 197 })
  expect(clipAt(137, duration, 30)).toEqual({ start: 137, end: 167 })
  expect(clipAt(214, duration, 30)).toEqual({ start: 190, end: 220 })
  expect(clipAt(211, duration)).toEqual({ start: 160, end: 220 })
  expect(clipAt(220, duration)).toEqual({ start: 160, end: 220 })
})
