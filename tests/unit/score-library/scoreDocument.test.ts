import { expect, test } from 'vitest'
import { applyScoreEdits, createScoreDocument, toScoreData } from '../../../shared/score-library/scoreDocument'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'

test('test_applyScoreEdits_when_lyrics_edited_then_replaces_measure_lyrics', () => {
  // Arrange
  const source = buildAudioScoreFixture()
  const lyrics = source.version.measures.map((_, index) => [{ startBeat: 1, text: `bar ${index + 1}` }])

  // Act
  const result = applyScoreEdits(source, { lyrics })

  // Assert
  expect(result.version.measures.map(measure => measure.lyrics)).toEqual(lyrics)
  expect(source.version.measures[0]!.lyrics).toEqual([])
})

test('test_applyScoreEdits_when_no_edits_then_returns_source', () => {
  // Arrange
  const source = buildAudioScoreFixture()

  // Act
  const result = applyScoreEdits(source, {})

  // Assert
  expect(result).toBe(source)
})

test('test_toScoreData_when_document_renamed_and_edited_then_uses_its_title_and_lyrics', () => {
  // Arrange
  const source = buildAudioScoreFixture()
  const lyrics = source.version.measures.map((_, index) => [{ startBeat: 1, text: `bar ${index + 1}` }])
  const document = { ...createScoreDocument({ id: 'score-1', title: '楓 (Live)', now: new Date() }), edits: { lyrics } }

  // Act
  const result = toScoreData({ document, source })

  // Assert
  expect(result.title).toBe('楓 (Live)')
  expect(result.version.measures.map(measure => measure.lyrics)).toEqual(lyrics)
})
