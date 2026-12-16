import { expect, test } from 'vitest'
import { normalizePlaybackBpm } from '../../../shared/audio/playbackTempo'

test('test_normalizePlaybackBpm_when_value_is_outside_range_then_clamps_value', () => {
  // Act & Assert
  expect(normalizePlaybackBpm(20)).toBe(40)
  expect(normalizePlaybackBpm(240)).toBe(200)
})
