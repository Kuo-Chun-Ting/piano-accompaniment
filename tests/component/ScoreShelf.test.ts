// @vitest-environment nuxt
import { expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ScoreShelf from '../../components/ScoreShelf.vue'
import type { ScoreDocumentSummary } from '../../shared/score-library/scoreDocument'

const now = new Date(2026, 11, 11, 15, 30)

function buildSummary(id: string, change: Partial<ScoreDocumentSummary> = {}): ScoreDocumentSummary {
  const time = new Date(2026, 11, 11, 15, 20).toISOString()
  return { id, title: id, createdAt: time, updatedAt: time, hasDraft: false, ...change }
}

async function mountShelf(scores: ScoreDocumentSummary[], persistent = true, transcription?: { title: string, label: string }) {
  return mountSuspended(ScoreShelf, { props: { scores, persistent, now, transcription } })
}

test('test_ScoreShelf_when_scores_listed_then_shows_titles_times_and_unsaved_edits', async () => {
  // Arrange
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:thumbnail')
  const scores = [buildSummary('楓', { hasDraft: true, thumbnail: new Blob(['png']) }), buildSummary('安靜')]

  // Act
  const wrapper = await mountShelf(scores)

  // Assert
  const tiles = wrapper.findAll('[data-test=score-tile]')
  expect(tiles.map(tile => tile.get('.title').text())).toEqual(['楓', '安靜'])
  expect(tiles[0]!.get('.meta').text()).toBe('Unsaved edits · 10 min ago')
  expect(tiles[1]!.get('.meta').text()).toBe('10 min ago')
  expect(tiles[0]!.find('img').exists()).toBe(true)
  expect(tiles[1]!.find('img').exists()).toBe(false)
  expect(wrapper.find('.shelf-head p').exists()).toBe(false)
})

test('test_ScoreShelf_when_storage_is_not_persistent_then_says_scores_are_not_kept', async () => {
  // Act
  const wrapper = await mountShelf([buildSummary('楓')], false)

  // Assert
  expect(wrapper.get('.shelf-head p').text()).toBe('Not saved after closing this tab')
})

test('test_ScoreShelf_when_tile_opened_or_file_chosen_from_new_score_then_emits_open_and_choose_file', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  const firstCell = wrapper.get('.grid > li')
  expect(firstCell.text()).toBe('New Score')
  const input = firstCell.get('input[type=file]')
  const file = new File(['RIFF'], '新歌.wav')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })

  // Act
  await wrapper.get('[data-test=score-tile] .open').trigger('click')
  await input.trigger('change')

  // Assert
  expect(wrapper.emitted('open')).toEqual([['楓']])
  expect(wrapper.emitted('chooseFile')).toEqual([[file]])
})

test('test_ScoreShelf_when_delete_confirmed_then_emits_remove', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  await wrapper.get('[aria-label="Delete 楓"]').trigger('click')
  const question = wrapper.get('.confirm h2').text()

  // Act
  await wrapper.get('[data-test=confirm-delete]').trigger('click')

  // Assert
  expect(question).toBe('Delete “楓”?')
  expect(wrapper.emitted('remove')).toEqual([['楓']])
})

test('test_ScoreShelf_when_delete_cancelled_then_keeps_score', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  await wrapper.get('[aria-label="Delete 楓"]').trigger('click')

  // Act
  await wrapper.get('[data-test=cancel-delete]').trigger('click')

  // Assert
  expect(wrapper.emitted('remove')).toBeUndefined()
})

test('test_ScoreShelf_when_renamed_then_emits_trimmed_title', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  await wrapper.get('[aria-label="Rename 楓"]').trigger('click')
  const input = wrapper.get('.rename input')
  const filled = (input.element as HTMLInputElement).value
  await input.setValue('  楓 (Live)  ')

  // Act
  await wrapper.get('.rename form').trigger('submit')

  // Assert
  expect(filled).toBe('楓')
  expect(wrapper.emitted('rename')).toEqual([['楓', '楓 (Live)']])
})

test('test_ScoreShelf_when_name_blank_or_unchanged_then_does_not_rename', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  await wrapper.get('[aria-label="Rename 楓"]').trigger('click')
  const input = wrapper.get('.rename input')

  // Act
  await input.setValue('   ')
  const blankSave = wrapper.get('[data-test=save-rename]').attributes('disabled')
  await input.setValue('楓')
  await wrapper.get('.rename form').trigger('submit')

  // Assert
  expect(blankSave).toBeDefined()
  expect(wrapper.emitted('rename')).toBeUndefined()
})

test('test_ScoreShelf_when_one_file_dropped_then_emits_choose_file', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  const file = new File(['RIFF'], '新歌.wav')

  // Act
  await wrapper.get('.score-shelf').trigger('drop', { dataTransfer: { files: [file] } })

  // Assert
  expect(wrapper.emitted('chooseFile')).toEqual([[file]])
})

test('test_ScoreShelf_when_transcribing_then_shows_card_after_new_score_and_blocks_new_files', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('安靜')], true, { title: '楓', label: 'Separating piano' })
  const cells = wrapper.findAll('.grid > li')

  // Act
  await cells[1]!.get('button').trigger('click')
  await wrapper.get('.score-shelf').trigger('drop', { dataTransfer: { files: [new File(['RIFF'], '新歌.wav')] } })

  // Assert
  expect(cells[1]!.text()).toContain('楓')
  expect(cells[1]!.text()).toContain('Separating piano')
  expect(wrapper.emitted('showTranscription')).toHaveLength(1)
  expect(cells[0]!.get('input[type=file]').attributes('disabled')).toBeDefined()
  expect(wrapper.emitted('chooseFile')).toBeUndefined()
})
