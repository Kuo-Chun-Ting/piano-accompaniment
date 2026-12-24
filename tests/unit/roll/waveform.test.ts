import { expect, test } from 'vitest'
import { readPeaks, wavePath } from '../../../shared/roll/waveform'

test('test_readPeaks_when_stereo_then_keeps_loudest_sample_of_each_slice', () => {
  // Arrange
  const left = Float32Array.from([0.1, -0.5, 0, 0])
  const right = Float32Array.from([0, 0.25, 0.75, -1])

  // Act
  const peaks = readPeaks([left, right], 2)

  // Assert
  expect(peaks).toEqual([0.5, 1])
})

test('test_readPeaks_when_shorter_than_requested_then_fills_every_slice', () => {
  // Act
  const peaks = readPeaks([Float32Array.from([0.5])], 3)

  // Assert
  expect(peaks).toEqual([0.5, 0.5, 0.5])
})

test('test_wavePath_when_recording_is_unfinished_then_leaves_remaining_paper_blank', () => {
  // Arrange
  const peaks = [0.5, 0, undefined]

  // Act
  const path = wavePath(peaks)

  // Assert
  expect(path).toBe('M0.5 0.5V1.5M1.5 0.98V1.02')
})
