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
  expect(firstCell.get('input').attributes('accept')).toBe('.wav,audio/wav')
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

test.each(['新歌.wav', '新歌.mp3'])('test_ScoreShelf_when_one_file_dropped_then_emits_choose_file (%s)', async name => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  const file = new File(['RIFF'], name)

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
  expect(cells[0]!.text()).toBe('New Score')
  expect(cells[1]!.text()).toContain('楓')
  expect(cells[1]!.text()).toContain('Separating piano')
  expect(wrapper.emitted('showTranscription')).toHaveLength(1)
  expect(wrapper.get('[aria-label=Import]').attributes('disabled')).toBeDefined()
  expect(cells[0]!.get('input[type=file]').attributes('disabled')).toBeDefined()
  expect(wrapper.emitted('chooseFile')).toBeUndefined()
})

test('test_ScoreShelf_when_json_selected_or_dropped_then_forwards_same_file', async () => {
  // Arrange
  const wrapper = await mountSuspended(ScoreShelf, { props: { scores: [], persistent: true } })
  const file = new File(['{}'], '楓.score.json')
  const input = wrapper.get('input[type=file]')
  // Act
  Object.defineProperty(input.element, 'files', { value: [file] })
  await input.trigger('change')
  await wrapper.get('.score-shelf').trigger('drop', { dataTransfer: { files: [file] } })
  // Assert
  expect(input.attributes('accept')).toContain('.json')
  expect(wrapper.emitted('importFile')).toEqual([[file], [file]])
  wrapper.unmount()
})

test('test_ScoreShelf_when_empty_then_only_import_is_available', async () => {
  // Act
  const wrapper = await mountShelf([])
  // Assert
  expect(wrapper.get('[aria-label="Import"]').attributes('title')).toBe('Import')
  expect(wrapper.find('[aria-label="Export"]').exists()).toBe(false)
  expect(wrapper.find('.grid').exists()).toBe(false)
  expect(wrapper.text()).not.toContain('JSON')
  wrapper.unmount()
})

test('test_ScoreShelf_when_card_export_opens_then_offers_both_formats_without_opening_score', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  const button = wrapper.get('[aria-label="Export 楓"]')
  // Act & Assert
  await button.trigger('click')
  expect(wrapper.findAll('[role=menuitem]').map(item => item.text())).toEqual(['PDF', 'Score'])
  await wrapper.get('[role=menu]').trigger('keydown', { key: 'Escape' })
  expect(button.attributes('aria-expanded')).toBe('false')
  expect(wrapper.emitted('open')).toBeUndefined()
  wrapper.unmount()
})
