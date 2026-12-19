import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { z } from 'zod'
import { buildAudioScoreFixture, buildAudioWavFixture, readPianoFlac } from '../../fixtures/audioScore'
import { createScoreDocument, toScoreData } from '../../../shared/score-library/scoreDocument'
import { exportLibraryFile, exportScoreFile, importScoreFile, MAX_SCORE_FILE_BYTES } from '../../../shared/score-library/scoreFile'
import { parseScoreData, ScoreDataSchema } from '../../../shared/schemas/scoreData'
import { buildPlaybackSchedule } from '../../../shared/audio/playbackSchedule'

function fixture() {
  const source = buildAudioScoreFixture()
  source.version.suggestions = [{ kind: 'pitch', id: 'p', at: 0, chord: 'G', staff: 'treble', pitch: 'C4', candidates: ['D4'] }]
  const document = createScoreDocument({ id: 'old', title: '楓 / Live', now: new Date(0) })
  document.revision = 9
  document.edits = { tempo: 96, reviewed: ['p'] }
  document.draft = { title: 'Draft', pedalIntervals: [{ startBeatOffset: 0, endBeatOffset: 1 }] }
  document.view = { transposeOffset: -2 }
  const audio = new Blob([new Uint8Array(readPianoFlac())], { type: 'audio/flac' })
  return { source, document, audio }
}

const stub_decode = async () => 28

test('test_sourceSchema_when_generated_then_matches_contract_and_plays_example', () => {
  // Arrange
  const schema = JSON.parse(readFileSync('docs/schemas/score-source.schema.json', 'utf8'))
  const example = JSON.parse(readFileSync('docs/schemas/score-source.example.json', 'utf8'))
  // Act
  const data = parseScoreData(example)
  // Assert
  expect(schema).toEqual(z.toJSONSchema(ScoreDataSchema))
  expect(schema.required).toEqual(['title', 'tempo', 'version'])
  expect(data.referenceAudio).toBeUndefined()
  expect(buildPlaybackSchedule(data.version, data.tempo).events.length).toBeGreaterThan(0)
  example.version.measures[0].staves[0].voices[0].events.pop()
  expect(() => parseScoreData(example)).toThrow()
})

test('test_scoreFile_when_round_tripped_then_preserves_music_audio_and_edits_separately', async () => {
  // Arrange
  const input = fixture()
  const original = structuredClone(input.source)
  // Act
  const file = await exportScoreFile(input)
  const copy = (await importScoreFile(file, stub_decode))[0]!
  // Assert
  expect(input.source).toEqual(original)
  expect(file.name).not.toMatch(/\//)
  expect(Object.keys(JSON.parse(await file.text())).sort()).toEqual(['draft','edits','schemaVersion','source','title','view'])
  expect(copy.document).toMatchObject({ title: input.document.title, edits: input.document.edits,
    draft: input.document.draft, view: input.document.view, revision: 0 })
  expect(copy.document.id).not.toBe('old')
  expect(copy.source).toEqual(original)
  expect(copy.audio?.type).toBe('audio/flac')
  expect(copy.source.referenceAudio?.src).toBe('piano.flac')
  expect(JSON.parse(await file.text()).source.referenceAudio.src).toBe('data:audio/flac;base64,' + readPianoFlac().toString('base64'))
  expect(toScoreData(copy).version.suggestions).toEqual([])
  expect(await copy.audio!.arrayBuffer()).toEqual(await input.audio.arrayBuffer())
})

test('test_importScoreFile_when_legacy_arrangement_fields_exist_then_keeps_the_score_without_them', async () => {
  // Arrange
  const input = fixture()
  input.source.version.measures[0]!.chords = [{ startBeat: 2, symbol: 'D/F#' }]
  const legacy = JSON.parse(await (await exportScoreFile(input)).text())
  legacy.source.version.level = 'easy'
  for (const bar of legacy.source.version.measures) {
    bar.intensity = 'strong'
    bar.sectionId = 'verse'
    bar.sectionLabel = 'Verse'
    bar.chordSymbols = ['C']
  }
  const file = new File([JSON.stringify(legacy)], 'legacy.score.json')

  // Act
  const copy = (await importScoreFile(file, stub_decode))[0]!

  // Assert
  expect(copy.source).toEqual(input.source)
  expect(copy.document.edits).toEqual(input.document.edits)
  expect(copy.document.draft).toEqual(input.document.draft)
})

test('test_importScoreFile_when_invalid_then_rejects_before_decoding', async () => {
  // Arrange
  const json = JSON.parse(await (await exportScoreFile(fixture())).text())
  const audio = json.source.referenceAudio
  const mock_decode = vi.fn(stub_decode)
  const invalid = [
    json.source, { ...json, schemaVersion: 2 }, { ...json, view: { transposeOffset: 14 } },
    { ...json, edits: { reviewed: ['missing'] } }, { ...json, draft: { bars: { 12: { staves: json.source.version.measures[0].staves, chords: [] } } } },
    { ...json, edits: { pedalIntervals: [{ startBeatOffset: 4, endBeatOffset: 49 }] } },
    { ...json, draft: { pedalIntervals: [{ startBeatOffset: 1, endBeatOffset: 3 }, { startBeatOffset: 2, endBeatOffset: 4 }] } },
    { ...json, draft: { lyrics: [[{ startBeat: 9, text: 'x' }]] } },
    ...[null, { ...audio, src: 'https://example.org/piano.wav' }, { ...audio, beatSeconds: [1,1] },
      { ...audio, scoreStartSeconds: 27 },
      { ...audio, src: 'data:audio/wav;base64,' + buildAudioWavFixture(1).toString('base64') },
      { ...audio, src: 'data:audio/flac;base64,' + buildAudioWavFixture(1).toString('base64') },
      { ...audio, src: 'data:audio/flac;base64,ZkxhQw==' }].map(referenceAudio => ({ ...json, source: { ...json.source, referenceAudio } })),
  ]
  // Act & Assert
  for (const data of invalid) {
    await expect(importScoreFile(new File([JSON.stringify(data)], 'test.json'), mock_decode)).rejects.toThrow()
  }
  expect(mock_decode).not.toHaveBeenCalled()
})

test('test_importScoreFile_when_audio_cannot_play_then_rejects_backup', async () => {
  // Arrange
  const file = await exportScoreFile(fixture())
  // Act & Assert
  await expect(importScoreFile(file, async () => { throw new Error('decode') })).rejects.toMatchObject({ code: 'invalidAudio' })
  await expect(importScoreFile(file, async () => 1)).rejects.toMatchObject({ code: 'invalidAudio' })
})

test('test_scoreFile_when_missing_or_oversized_then_rejects_score', async () => {
  // Arrange
  const input = fixture()
  const huge = await exportScoreFile(input)
  Object.defineProperty(huge, 'size', { value: MAX_SCORE_FILE_BYTES + 1 })
  // Act & Assert
  await expect(importScoreFile(huge, stub_decode)).rejects.toMatchObject({ code: 'tooLarge', params: { size: 40 } })
  await expect(exportScoreFile({ ...input, audio: null })).rejects.toMatchObject({ code: 'invalidAudio' })
  await expect(exportScoreFile({ ...input, audio: huge })).rejects.toMatchObject({ code: 'tooLarge', params: { size: 40 } })
})

test('test_importScoreFile_when_exactly_at_limit_then_reads_json', async () => {
  // Arrange
  const file = await exportScoreFile(fixture())
  Object.defineProperty(file, 'size', { value: MAX_SCORE_FILE_BYTES })
  // Act
  const copy = (await importScoreFile(file, stub_decode))[0]!
  // Assert
  expect(copy.document.title).toBe('楓 / Live')
})

test('test_exportScoreFile_when_legacy_wav_is_large_then_explains_retranscription_before_size_check', async () => {
  // Arrange
  const audio = new Blob([new Uint8Array(buildAudioWavFixture(1))])
  Object.defineProperty(audio, 'size', { value: MAX_SCORE_FILE_BYTES + 1 })
  const mock_read = vi.spyOn(audio, 'arrayBuffer')
  // Act & Assert
  await expect(exportScoreFile({ ...fixture(), audio })).rejects.toMatchObject({ code: 'legacyAudio' })
  expect(mock_read).not.toHaveBeenCalled()
})

test('test_importScoreFile_when_flac_is_truncated_then_rejects_partial_decode', async () => {
  // Arrange
  const file = await exportScoreFile(fixture())
  // Act & Assert
  await expect(importScoreFile(file, async () => 27)).rejects.toMatchObject({ code: 'invalidAudio' })
})

test.each([1, 2])('test_exportLibraryFile_when_round_tripped_then_preserves_order_and_independent_copies (%i)', async count => {
  // Arrange
  const inputs = Array.from({ length: count }, (_, index) => {
    const score = fixture()
    score.document.title = 'Song ' + index
    return score
  })
  // Act
  const file = await exportLibraryFile(inputs.map(input => input.document), async item => inputs.find(input => input.document === item)!)
  const copies = await importScoreFile(file, stub_decode)
  // Assert
  expect(file.name).toBe('Scores.library.json')
  expect(JSON.parse(await file.text())).toMatchObject({ schemaVersion: 1, scores: inputs.map(() => ({ schemaVersion: 1 })) })
  expect(new Set(copies.map(copy => copy.document.id)).size).toBe(count)
  for (const [index, { document, source, audio }] of inputs.entries()) {
    const copy = copies[index]!
    expect(copy.document).toMatchObject({ title: document.title, edits: document.edits, draft: document.draft, view: document.view })
    expect(copy.source).toEqual(source)
    expect(await copy.audio!.arrayBuffer()).toEqual(await audio.arrayBuffer())
  }
})

test('test_importScoreFile_when_invalid_library_then_rejects_entire_file_and_identifies_bad_entry', async () => {
  // Arrange
  const song = JSON.parse(await (await exportScoreFile(fixture())).text())
  const read = (data: unknown) => importScoreFile(new File([JSON.stringify(data)], 'renamed'), stub_decode)
  // Act & Assert
  await expect(read({ schemaVersion: 1, scores: [] })).rejects.toThrow()
  await expect(read({ schemaVersion: 2, scores: [song] })).rejects.toMatchObject({ code: 'invalidScore' })
  await expect(read({ ...song, scores: [song] })).rejects.toThrow()
  await expect(read({ schemaVersion: 1, scores: [song, { ...song, schemaVersion: 7 }] })).rejects.toMatchObject({ code: 'version', entry: 2 })
})

test('test_exportLibraryFile_when_audio_unavailable_then_identifies_all_affected_titles', async () => {
  // Arrange
  const entries = ['楓', '安靜', '夜曲'].map(title => ({ id: title, title }))
  const wav = new Blob([new Uint8Array(buildAudioWavFixture(1))])
  // Act & Assert
  await expect(exportLibraryFile(entries, async item => ({
    ...fixture(), audio: item.title === '安靜' ? null : wav,
  }))).rejects.toMatchObject({
    groups: [
      { code: 'legacyAudio', titles: ['楓', '夜曲'] },
      { code: 'invalidAudio', titles: ['安靜'] },
    ],
  })
})

test('test_exportScoreFile_when_audio_is_stored_then_checks_header_without_decoding', async () => {
  // Arrange
  const input = fixture()
  const invalid = input.audio.slice(0, 20)
  // Act & Assert
  await expect(exportScoreFile(input)).resolves.toBeInstanceOf(File)
  await expect(exportScoreFile({ ...input, audio: invalid })).rejects.toMatchObject({ code: 'invalidAudio' })
})
