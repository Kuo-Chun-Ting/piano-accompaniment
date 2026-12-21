import { expect, test } from 'vitest'
import { encodeClip } from '../../../shared/clip/pcm'
import { uploadWavError, wavDuration } from '../../../shared/audio-transcription/uploadWav'

test('test_encodeClip_when_stereo_then_preserves_rests_and_exact_boundaries', () => {
  // Arrange
  const samples = [new Float32Array([1, 0, .5, -.5, 1]), new Float32Array([1, .25, -.25, 0, 1])]
  // Act
  const bytes = encodeClip(samples, 48000, 1, 3)
  const audio = new DataView(bytes.buffer, 44)
  // Assert
  expect(bytes.length).toBe(56)
  expect(wavDuration(bytes, bytes.length)).toBe(3 / 48000)
  expect(Array.from({ length: 6 }, (_, index) => audio.getInt16(index * 2, true))).toEqual([0, 8192, 16384, -8192, -16383, 0])
})

test('test_encodeClip_when_silent_short_or_over_limit_then_rejects_without_padding', () => {
  // Arrange
  const frames = 44100 * 60
  const audio = new Float32Array(frames + 1)
  // Act & Assert
  expect(() => encodeClip([audio], 44100, 0, frames)).toThrow()
  audio[1] = 1
  expect(() => encodeClip([audio], 44100, 0, frames + 1)).toThrow()
  expect(() => encodeClip([audio], 44100, 2, frames)).toThrow()
  const full = encodeClip([audio], 44100, 0, frames)
  expect(uploadWavError(full, full.length)).toBeUndefined()
  expect(wavDuration(full, full.length)).toBe(60)
})
