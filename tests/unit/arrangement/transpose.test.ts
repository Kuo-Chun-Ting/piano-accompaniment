import { expect, test } from 'vitest'
import { analyzeScore, tonicName, offsetForKey, targetKey, transposeVersion } from '../../../shared/arrangement/transpose'
import { normalizeSamplePitch } from '../../../shared/audio/pianoSamples'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'
import type { ScoreKeySignature } from '../../../shared/arrangement/types'

function score(signature: ScoreKeySignature, pitches: string[]) {
  const version = buildAudioScoreFixture().version
  version.keySignature = signature
  version.measures = version.measures.slice(0, 1)
  for (const staff of version.measures[0]!.staves) {
    staff.voices[0]!.events[0]!.notes = pitches.map(pitch => ({ pitch }))
  }
  return version
}

test('test_transpose_when_D_moves_to_Db_then_spells_both_hands_and_slash_chord', () => {
  // Arrange
  const version = score('D', ['D4', 'F#4', 'A4'])
  version.measures[0]!.chords = [{ startBeat: 2, symbol: 'D/F#' }]
  const source = analyzeScore(version)
  // Act
  const shifted = transposeVersion(version, offsetForKey(source, 1)!, source)
  // Assert
  expect(shifted.keySignature).toBe('Db')
  expect(shifted.measures[0]!.chords).toEqual([{ startBeat: 2, symbol: 'Db/F' }])
  for (const staff of shifted.measures[0]!.staves) {
    expect(staff.voices[0]!.events[0]!.notes.map(n => n.pitch)).toEqual(['Db4', 'F4', 'Ab4'])
  }
  expect(transposeVersion(version, 0, source)).toBe(version)
})

test('test_transpose_when_source_is_C_sharp_then_keeps_signature_and_plays_enharmonics', () => {
  const version = score('C#', ['C#4', 'E#4', 'G#4'])
  const source = analyzeScore(version)
  expect(tonicName(source.key!)).toBe('C♯')
  expect(transposeVersion(version, 12, source).keySignature).toBe('C#')
  expect(normalizeSamplePitch('E#4')).toBe('F4')
  expect(normalizeSamplePitch('B#3')).toBe('C4')
  expect(normalizeSamplePitch('Cb4')).toBe('B3')
})

test('test_transpose_when_minor_then_keeps_mode_and_prefers_simpler_signature', () => {
  const version = score('C', ['A3', 'C4', 'E4'])
  const source = analyzeScore(version)
  expect(tonicName(source.key!)).toBe('A')
  expect(source.key?.mode).toBe('minor')
  expect(tonicName(targetKey(source.key!, 1))).toBe('C♯')
  expect(targetKey(source.key!, 1).mode).toBe('minor')
  expect(transposeVersion(version, 4, source).keySignature).toBe('E')
})

test('test_transpose_when_register_is_limited_then_uses_in_range_direction_or_disables', () => {
  const version = score('C', ['C7', 'E7', 'G7', 'C8'])
  const source = analyzeScore(version)
  expect(source.maxOffset).toBe(0)
  expect(offsetForKey(source, 1)).toBe(-11)
  version.measures[0]!.staves[1]!.voices[0]!.events[0]!.notes.push({ pitch: 'A0' })
  expect(offsetForKey(analyzeScore(version), 1)).toBeUndefined()
})

test('test_transpose_when_no_notes_then_no_named_keys_and_steps_preserve_rests', () => {
  const version = score('C', [])
  const source = analyzeScore(version)
  expect(source.key).toBeNull()
  expect(transposeVersion(version, 1, source).measures[0]!.staves).toEqual(version.measures[0]!.staves)
})
