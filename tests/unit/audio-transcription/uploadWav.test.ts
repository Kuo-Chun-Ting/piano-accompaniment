import { expect, test } from 'vitest'
import { buildAudioWavFixture } from '../../fixtures/audioScore'
import { MAX_AUDIO_UPLOAD_BYTES } from '../../../shared/audio-transcription/job'
import { wavDuration, validateNormalizedUpload } from '../../../shared/audio-transcription/uploadWav'

test('test_uploadLimits_when_25_MB_and_60_seconds_then_accepts_exact_limits', () => {
  // Arrange
  const wav = buildAudioWavFixture(60)
  // Act & Assert
  expect(MAX_AUDIO_UPLOAD_BYTES).toBe(25_000_000)
  expect(wavDuration(wav.subarray(0, 44), wav.byteLength)).toBe(60)
  expect(() => validateNormalizedUpload(wav)).not.toThrow()
  expect(() => validateNormalizedUpload(buildAudioWavFixture(60 + 1 / 8000))).toThrow('60 seconds')
})

test('test_wavDuration_when_padded_metadata_and_float_format_then_counts_audio_frames_only', () => {
  // Arrange
  const wav = buildAudioWavFixture(1)
  wav.writeUInt16LE(3, 20)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(32, 34)
  const input = Buffer.concat([wav.subarray(0, 36), Buffer.from('JUNK\x01\0\0\0x\0'), wav.subarray(36)])
  // Act & Assert
  expect(wavDuration(input, input.length)).toBe(0.5)
  expect(wavDuration(input.subarray(0, 44), input.length)).toBeUndefined()
})

test('test_wavDuration_when_unknown_or_truncated_then_defers_until_decoded_and_rejects_invalid_output', () => {
  // Arrange
  const wav = buildAudioWavFixture(1)
  // Act & Assert
  expect(wavDuration(wav, wav.length - 1)).toBeUndefined()
  wav.writeUInt32LE(0, 40)
  expect(wavDuration(wav, wav.length)).toBeUndefined()
  expect(() => validateNormalizedUpload(wav)).toThrow('WAV')
  wav.write('RF64', 0)
  wav.writeUInt32LE(0xffffffff, 40)
  expect(wavDuration(wav, wav.length)).toBeUndefined()
})
