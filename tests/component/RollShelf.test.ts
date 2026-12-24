// @vitest-environment nuxt
import { expect, test } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import RollShelf from '../../components/RollShelf.vue'
import type { ScoreDocumentSummary } from '../../shared/score-library/scoreDocument'

const now = new Date(2026, 11, 11, 15, 30)

function buildSummary(id: string, change: Partial<ScoreDocumentSummary> = {}): ScoreDocumentSummary {
  const time = new Date(2026, 11, 11, 15, 20).toISOString()
  return { id, title: id, createdAt: time, updatedAt: time, hasDraft: false, ...change }
}

async function mountShelf(scores: ScoreDocumentSummary[], change: Record<string, unknown> = {}): Promise<VueWrapper> {
  const stub_strip = async () => ({ treble: 'M0 10H5', bass: '' })
  return mountSuspended(RollShelf, { props: { scores, slots: [null, null, null], openedAt: {}, persistent: true, now, readStrip: stub_strip, ...change } })
}

function listTitles(wrapper: VueWrapper): string[] {
  return wrapper.findAll('[data-test=song] .title').map(title => title.text())
}

async function chooseFromMenu(wrapper: VueWrapper, title: string, item: string): Promise<void> {
  await wrapper.get(`[aria-label="More actions for “${title}”"]`).trigger('click')
  await wrapper.get(`[data-test=${item}]`).trigger('click')
}

test('test_RollShelf_when_scores_listed_then_shows_count_times_and_the_song_on_the_stand', async () => {
  // Arrange
  const scores = [buildSummary('楓', { hasDraft: true }), buildSummary('安靜')]

  // Act
  const wrapper = await mountShelf(scores, { current: '安靜' })

  // Assert
  const songs = wrapper.findAll('[data-test=song]')
  expect(wrapper.get('.count').text()).toBe('2')
  expect(songs.map(song => song.get('.meta').text())).toEqual(['Unsaved edits · 10 min ago', '10 min ago'])
  expect(songs.map(song => song.get('.open').attributes('aria-current'))).toEqual(['false', 'true'])
})

test('test_RollShelf_when_order_changes_then_sorts_by_last_opening_or_title', async () => {
  // Arrange
  const wrapper = await mountShelf(['Etude', 'Unify', 'Ballade'].map(id => buildSummary(id)), { openedAt: { Etude: now.getTime(), Unify: now.getTime() + 1 } })

  // Act
  const recent = listTitles(wrapper)
  await wrapper.get('[data-test=by-title]').trigger('click')

  // Assert
  expect(recent).toEqual(['Unify', 'Etude', 'Ballade'])
  expect(listTitles(wrapper)).toEqual(['Ballade', 'Etude', 'Unify'])
})

test('test_RollShelf_when_searching_then_filters_and_says_when_nothing_matches', async () => {
  // Arrange
  const wrapper = await mountShelf(['楓', '安靜', 'Nocturne'].map(id => buildSummary(id)))

  // Act
  await wrapper.get('input[type=search]').setValue('NOC')
  const found = listTitles(wrapper)
  await wrapper.get('input[type=search]').setValue('晴天')

  // Assert
  expect(found).toEqual(['Nocturne'])
  expect(listTitles(wrapper)).toEqual([])
  expect(wrapper.get('.none').text()).toBe('No scores match “晴天”.')
})

test('test_RollShelf_when_an_example_was_removed_then_still_offers_it', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('example-unify', { title: 'Unify' })])

  // Act
  const offered = wrapper.findAll('[data-test=example]')
  await offered[0]!.trigger('click')

  // Assert
  expect(listTitles(wrapper)).toEqual(['Unify'])
  expect(offered.map(example => example.get('strong').text())).toEqual(['Greensleeves', 'Gymnopédie No. 1'])
  expect(wrapper.emitted('openExample')?.[0]?.[0]).toMatchObject({ slug: 'greensleeves' })
})

test('test_RollShelf_when_song_actions_pressed_then_tells_listening_reading_and_editing_apart', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])

  // Act
  for (const target of ['.open', '[data-test=play]', '[data-test=read]', '[data-test=edit]']) await wrapper.get('[data-test=song]').get(target).trigger('click')

  // Assert
  expect(wrapper.emitted('select')).toEqual([['楓']])
  expect(wrapper.emitted('play')).toEqual([['楓']])
  expect(wrapper.emitted('open')).toEqual([['楓', 'read'], ['楓', 'edit']])
})

test('test_RollShelf_when_book_is_placed_then_waits_for_the_user_to_choose_where', async () => {
  // Arrange
  const wrapper = await mountShelf(['楓', '安靜'].map(id => buildSummary(id)), { slots: ['安靜', null, null] })

  // Act
  await chooseFromMenu(wrapper, '楓', 'place')
  const before = wrapper.emitted('arrange')
  await wrapper.findAll('[data-test=slot]')[0]!.get('.spine').trigger('click')

  // Assert
  expect(before).toBeUndefined()
  expect(wrapper.emitted('arrange')).toEqual([[['楓', null, null]]])
  expect(wrapper.emitted('select')).toBeUndefined()
})

test('test_RollShelf_when_book_is_taken_back_then_empties_only_its_place', async () => {
  // Arrange
  const wrapper = await mountShelf(['楓', '安靜'].map(id => buildSummary(id)), { slots: ['安靜', '楓', null] })

  // Act
  await wrapper.findAll('[data-test=slot]')[1]!.get('.take').trigger('click')
  await chooseFromMenu(wrapper, '安靜', 'take-back')

  // Assert
  expect(wrapper.emitted('arrange')).toEqual([[['安靜', null, null]], [[null, '楓', null]]])
  expect(wrapper.emitted('remove')).toBeUndefined()
})

test('test_RollShelf_when_renamed_in_place_then_emits_trimmed_title_only_if_it_changed', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])

  // Act
  for (const title of ['  楓葉 ', '楓', '   ']) {
    await chooseFromMenu(wrapper, '楓', 'rename')
    await wrapper.get('.rename input').setValue(title)
    await wrapper.get('.rename').trigger('submit')
  }

  // Assert
  expect(wrapper.emitted('rename')).toEqual([['楓', '楓葉']])
  expect(wrapper.find('.rename').exists()).toBe(false)
})

test('test_RollShelf_when_rename_escaped_then_keeps_title', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  await chooseFromMenu(wrapper, '楓', 'rename')
  await wrapper.get('.rename input').setValue('楓葉')

  // Act
  await wrapper.get('.rename input').trigger('keydown', { key: 'Escape' })

  // Assert
  expect(wrapper.emitted('rename')).toBeUndefined()
  expect(wrapper.get('.title').text()).toBe('楓')
})

test('test_RollShelf_when_deleting_then_only_removes_after_confirmation', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])
  await chooseFromMenu(wrapper, '楓', 'delete')
  const question = wrapper.get('.confirm h2').text()

  // Act
  await wrapper.get('[data-test=cancel]').trigger('click')
  const kept = wrapper.emitted('remove')
  await chooseFromMenu(wrapper, '楓', 'delete')
  await wrapper.get('[data-test=confirm]').trigger('click')

  // Assert
  expect(question).toBe('Delete “楓”?')
  expect(kept).toBeUndefined()
  expect(wrapper.emitted('remove')).toEqual([['楓']])
})

test('test_RollShelf_when_exporting_one_song_then_offers_both_formats', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])

  // Act
  for (const format of ['pdf', 'score']) await chooseFromMenu(wrapper, '楓', `export-${format}`)

  // Assert
  expect(wrapper.emitted('exportCard')).toEqual([['楓', 'pdf'], ['楓', 'score']])
})

test('test_RollShelf_when_transfer_waits_for_confirmation_then_names_it_and_emits_the_answer', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')])

  // Act
  await wrapper.setProps({ confirmation: { action: 'Import', count: 1, titles: ['安靜'], run: async () => {} } })
  const question = wrapper.get('.confirm h2').text()
  await wrapper.get('[data-test=confirm]').trigger('click')

  // Assert
  expect(question).toBe('Import “安靜”?')
  expect(wrapper.emitted('confirmTransfer')).toHaveLength(1)
})

test('test_RollShelf_when_transcribing_then_new_score_shows_the_job_and_import_waits', async () => {
  // Arrange
  const wrapper = await mountShelf([buildSummary('楓')], { transcription: { title: '新歌', label: 'Separating piano…' }, locked: true })

  // Act
  await wrapper.get('.working').trigger('click')

  // Assert
  expect(wrapper.get('.working').text()).toContain('新歌')
  expect(wrapper.get('.working [role=status]').text()).toBe('Separating piano…')
  expect(wrapper.get('[aria-label=Import]').attributes('disabled')).toBeDefined()
  expect(wrapper.emitted('create')).toHaveLength(1)
})

test('test_RollShelf_when_storage_is_not_persistent_then_says_scores_are_not_kept', async () => {
  // Act
  const wrapper = await mountShelf([], { persistent: false })

  // Assert
  expect(wrapper.text()).toContain('Not saved after closing this tab')
  expect(wrapper.find('[aria-label=Export]').exists()).toBe(false)
})
