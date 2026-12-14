import { expect, test } from 'vitest'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'
import { pitchToMidi } from '../../../shared/arrangement/pitch'
import type { ScoreChord, ScoreVersion } from '../../../shared/arrangement/types'
import { reviewPitches, scoreHarmony } from '../../../shared/audio-transcription/harmonyReview'
import type { PitchEnergyFile } from '../../../shared/audio-transcription/onsetCleaning'
import { buildScoreTimeline } from '../../../shared/audio-transcription/scoreTimeline'
import { convertTranscriptionToScore } from '../../../shared/audio-transcription/midiToScore'
import { reviewTranscription } from '../../../shared/audio-transcription/scoreReview'
import { noteSpans } from '../../../shared/score-editing/notes'

function score(groups: string[][], chords: ScoreChord[] = []): ScoreVersion {
  const version = buildAudioScoreFixture().version
  version.measures = version.measures.slice(0, 1)
  version.keySignature = 'C'
  const bar = version.measures[0]!
  bar.chords = chords
  bar.staves[1]!.voices[0]!.events[0]!.notes = []
  bar.staves[0]!.voices[0]!.events = groups.map((pitches, i) => ({
    startBeat: i + 1, durationBeats: i === groups.length - 1 ? 4 - i : 1,
    notes: pitches.map(pitch => ({ pitch })),
  }))
  return version
}

function attack(at: number, pitch: string) {
  return { at, midi: pitchToMidi(pitch), startSeconds: 1, endSeconds: 1.5 }
}

function energy(peaks: Record<string, number> = {}, background = 0): PitchEnergyFile {
  return {
    noiseFloor: 0.01,
    pitches: Object.entries(peaks).map(([pitch, value]) => ({
      midi: pitchToMidi(pitch), startSeconds: 0, frameSeconds: 0.01,
      values: Array.from({ length: 150 }, (_, i) => i < 100 ? background : value),
    })),
  }
}

test('test_scoreHarmony_when_extended_chords_include_a_slash_bass_then_preserves_each_chord_tone', () => {
  // Arrange
  const version = score([[]], [
    { startBeat: 3, symbol: 'C7sus4' }, { startBeat: 1, symbol: 'B♭maj7/D♭' },
    { startBeat: 4, symbol: 'F#m7' }, { startBeat: 2, symbol: 'Gsus2' },
  ])

  // Act
  const harmony = scoreHarmony(version)

  // Assert
  expect(harmony.map(h => [h.at, h.symbol, h.tones])).toEqual([
    [0, 'Bbmaj7/Db', [10, 2, 5, 9, 1]], [1, 'Gsus2', [7, 9, 2]],
    [2, 'C7sus4', [0, 5, 7, 10]], [3, 'F#m7', [6, 9, 1, 4]],
  ])
})

test('test_scoreHarmony_when_a_chord_is_unsupported_then_does_not_extend_the_previous_label', () => {
  // Arrange
  const version = score([[], ['F#4']], [{ startBeat: 1, symbol: 'C' }, { startBeat: 2, symbol: 'C7alt' }])

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [attack(1, 'F#4')], energy())

  // Assert
  expect(hints).toEqual([])
})

test('test_scoreHarmony_when_no_symbols_then_infers_only_supported_groups_without_writing_on_score', () => {
  // Arrange
  const version = score([['C3', 'E3', 'G3'], ['D4'], ['F3', 'A3', 'C4', 'Eb4'], ['A4']])
  const original = structuredClone(version)

  // Act
  const harmony = scoreHarmony(version)

  // Assert
  expect(harmony).toMatchObject([
    { at: 0, symbol: 'C', inferred: true }, { at: 2, symbol: 'F7', inferred: true },
  ])
  expect(version).toEqual(original)
  expect(scoreHarmony(score([['C3', 'E3'], ['D3'], ['D4']]))).toEqual([])
})

test('test_reviewPitches_when_a_note_belongs_to_key_or_chord_then_excludes_it', () => {
  // Arrange
  const version = score([['Bb4', 'D4', 'F4', 'Ab4']], [{ startBeat: 1, symbol: 'C7sus4/Ab' }])
  const attacks = ['Bb4', 'D4', 'F4', 'Ab4'].map(pitch => attack(0, pitch))

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), attacks, energy())

  // Assert
  expect(hints).toEqual([])
})

test('test_reviewPitches_when_note_is_chromatic_passing_or_neighbor_tone_then_leaves_phrase_alone', () => {
  // Arrange
  const chords = [{ startBeat: 1, symbol: 'C' }]
  const passing = score([['F4'], ['F#4'], ['G4']], chords)
  const neighbor = score([['G4'], ['F#4'], ['G4']], chords)

  // Act
  const hints = [passing, neighbor].flatMap(v => reviewPitches(v, scoreHarmony(v), [attack(1, 'F#4')], energy()))

  // Assert
  expect(hints).toEqual([])
})

test('test_reviewPitches_when_the_strongest_neighbor_is_already_held_then_never_doubles_it_or_changes_the_note', () => {
  // Arrange
  const version = score([[], ['F#5']], [{ startBeat: 1, symbol: 'F/A' }])
  version.measures[0]!.staves[1]!.voices[0]!.events[0]!.notes = [{ pitch: 'F5' }]
  const samples = energy({ F5: 0.9, 'F#5': 0.001, G5: 0.18 })

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [attack(1, 'F#5')], samples)

  // Assert
  expect(hints).toEqual([{ at: 1, midi: 78, chord: 'F/A', candidates: [79] }])
})

test('test_reviewPitches_when_energy_is_ambiguous_or_missing_then_offers_neighbors_without_auto_change', () => {
  // Arrange
  const version = score([['F#4']], [{ startBeat: 1, symbol: 'C' }])
  const attacks = [attack(0, 'F#4')]

  // Act
  const results = [
    energy({ F4: 0.4, 'F#4': 0.2, G4: 0.5 }),
    energy({ 'F#4': 0, G4: 1 }),
    energy({ F4: 0, 'F#4': 0, G4: 1 }, 1),
  ].map(samples => reviewPitches(version, scoreHarmony(version), attacks, samples))

  // Assert
  for (const hints of results) {
    expect(hints).toEqual([{ at: 0, midi: 66, chord: 'C', candidates: [67, 65] }])
  }
})

test('test_reviewPitches_when_silent_pitch_has_an_uncontested_chord_tone_attack_then_offers_the_strongest_candidate_first', () => {
  // Arrange
  const version = score([['F#4']], [{ startBeat: 1, symbol: 'C' }])
  const samples = energy({ F4: 0.02, 'F#4': 0.001, G4: 0.8 })

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [attack(0, 'F#4')], samples)

  // Assert
  expect(hints).toEqual([{ at: 0, midi: 66, chord: 'C', candidates: [67, 65] }])
})

test('test_reviewPitches_when_inferred_chord_is_unconfirmed_then_never_changes_an_isolated_note_automatically', () => {
  // Arrange
  const version = score([['C3', 'E3', 'G3'], ['F#4']])
  const samples = energy({ F4: 0.02, 'F#4': 0.001, G4: 0.8 })

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [attack(1, 'F#4')], samples)

  // Assert
  expect(hints).toEqual([{ at: 1, midi: 66, chord: 'C', candidates: [67, 65] }])
})

test('test_scoreHarmony_when_chord_is_broken_across_two_beats_then_uses_the_bass_entry_for_pedal_comparison', () => {
  // Arrange
  const version = score([['A2', 'C6'], ['E3', 'E5'], ['B5'], ['C4']])
  const next = score([['E3', 'B5'], ['G3', 'D5'], ['G5'], ['D4']])
  version.measures.push({ ...next.measures[0]!, index: 2 })

  // Act
  const harmony = scoreHarmony(version)

  // Assert
  expect(harmony).toMatchObject([
    { at: 0, end: 4, symbol: 'Am', inferred: true },
    { at: 4, symbol: 'Em7', inferred: true },
  ])
})

test('test_reviewPitches_when_distinct_chords_confirm_inference_then_a_strong_attack_only_ranks_candidates', () => {
  // Arrange
  const version = score([['C3', 'E3', 'G3'], ['C3', 'E3', 'G3'], ['F#4']])
  const samples = energy({ F4: 0.02, 'F#4': 0.001, G4: 0.8 })

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [attack(2, 'F#4')], samples)

  // Assert
  expect(hints).toEqual([{ at: 2, midi: 66, chord: 'C', candidates: [67, 65] }])
})

test('test_reviewPitches_when_raw_adjacent_notes_overlap_before_quantization_then_remains_advisory', () => {
  // Arrange
  const version = score([['G4'], ['F#4']], [{ startBeat: 1, symbol: 'C' }])
  const samples = energy({ F4: 0.02, 'F#4': 0.001, G4: 0.8 })
  const before = { ...attack(0, 'G4'), startSeconds: 0, endSeconds: 1.1 }

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [before, attack(1, 'F#4')], samples)

  // Assert
  expect(hints).toEqual([{ at: 1, midi: 66, chord: 'C', candidates: [67, 65] }])
})

test('test_reviewPitches_when_a_chromatic_pitch_sounds_over_a_full_triad_then_suggests_without_changing_it', () => {
  // Arrange
  const version = score([['C3', 'E3', 'G3', 'F#4']])
  const samples = energy({ F4: 0.02, 'F#4': 0.001, G4: 0.8 })

  // Act
  const hints = reviewPitches(version, scoreHarmony(version), [attack(0, 'F#4')], samples)

  // Assert
  expect(hints).toEqual([{ at: 0, midi: 66, chord: 'C', candidates: [67, 65] }])
})

test('test_reviewTranscription_when_a_supported_correction_spans_bars_then_preserves_both_heads_with_one_suggestion', () => {
  // Arrange
  const chord = (startSeconds: number, pitches: number[]) => pitches.map(midi =>
    ({ midi, startSeconds, endSeconds: startSeconds + 1, velocity: 65 }))
  const input = {
    notes: [...chord(0, [48, 52, 55]), ...chord(2, [48, 52, 55]),
      ...chord(3.75, [66]), ...chord(5, [62]), ...chord(6, [65])],
    bpm: 60, durationSeconds: 8,
  }
  const timeline = buildScoreTimeline(input)
  const version = convertTranscriptionToScore(input, timeline)
  const samples = energy({ F4: 0.02, 'F#4': 0.001, G4: 0.8 })
  for (const pitch of samples.pitches) pitch.startSeconds = 2.75

  // Act
  const reviewed = reviewTranscription(version, input, timeline, samples, [])

  // Assert
  expect(reviewed.suggestions).toMatchObject([
    { kind: 'pitch', at: 3.75, pitch: 'F#4', candidates: ['G4', 'F4'] },
  ])
  expect(noteSpans(reviewed).find(n => n.start === 3.75)).toMatchObject({ pitch: 'F#4', duration: 1 })
  expect(reviewed.measures).toEqual(version.measures)
})
