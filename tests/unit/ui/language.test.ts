import { expect, test } from 'vitest'
import { AUDIO_SCORE_PHASES, audioScoreStageKey } from '../../../shared/audio-transcription/job'
import { scoreExamples } from '../../../shared/score-library/scoreExamples'
import { browserLanguage, messages, resolveLanguage, storedLanguage } from '../../../shared/ui/language'

test('test_browserLanguage_when_preferences_vary_then_selects_first_supported_language', () => {
  // Arrange
  const cases: [string[], string][] = [
    [['zh-CN', 'en'], 'zh-TW'], [['zh-Hans'], 'zh-TW'], [['zh'], 'zh-TW'],
    [['fr', 'zh-HK'], 'zh-TW'], [['ZH-hant-TW'], 'zh-TW'], [['en-GB'], 'en'],
    [['en-US', 'zh-TW'], 'en'], [['fr'], 'en'], [[], 'en'],
  ]
  // Act & Assert
  for (const [languages, expected] of cases) expect(browserLanguage(languages)).toBe(expected)
})

test('test_storedLanguage_when_selecting_browser_default_then_resumes_following_browser', () => {
  // Arrange
  const preferred = 'zh-TW'
  // Act & Assert
  expect(storedLanguage('en', preferred)).toBe('en')
  expect(storedLanguage('zh-TW', preferred)).toBeNull()
})

test('test_resolveLanguage_when_preference_is_stored_then_uses_only_supported_languages', () => {
  // Arrange
  const preferred = 'zh-TW'
  // Act & Assert
  expect(resolveLanguage(null, preferred)).toBe('zh-TW')
  expect(resolveLanguage('unknown', preferred)).toBe('zh-TW')
  expect(resolveLanguage('en', preferred)).toBe('en')
})

test('test_messages_when_keys_are_built_dynamically_then_english_covers_stages_examples_and_modes', () => {
  // Arrange
  const { transcription, stages: studioStages, examples, key } = messages.en
  // Act
  const stages = [...AUDIO_SCORE_PHASES, audioScoreStageKey('starting'), audioScoreStageKey('unknown')]
  // Assert
  for (const stage of stages) {
    expect(transcription).toHaveProperty(stage)
    expect(studioStages).toHaveProperty(stage)
  }
  for (const example of scoreExamples) expect(examples).toHaveProperty(example.slug)
  for (const mode of ['major', 'minor']) expect(key).toHaveProperty(mode)
})

test('test_messages_when_playing_in_chinese_then_room_and_workspace_share_source_names', () => {
  // Arrange
  const { studio, common, playback } = messages['zh-TW']
  // Act
  const room = [studio.score, studio.original]
  const workspace = [common.score, playback.piano]
  // Assert
  expect(room).toEqual(['樂譜', '原音'])
  expect(workspace).toEqual(room)
})

function parameters(messages: Record<string, Record<string, string>>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(messages).flatMap(([group, entries]) =>
    Object.entries(entries).map(([key, text]) => {
      expect(text.trim()).not.toBe('')
      return [group + '.' + key, [...new Set(text.match(/{\w+}/g))].sort()]
    })))
}

test('test_messages_when_translations_change_then_keys_and_parameters_match_english', () => {
  // Arrange
  const dictionaries = Object.values(messages)
  // Act
  const expected = parameters(messages.en)
  // Assert
  for (const dictionary of dictionaries) expect(parameters(dictionary)).toEqual(expected)
})
