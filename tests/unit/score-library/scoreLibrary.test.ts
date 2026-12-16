// @vitest-environment nuxt
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { expect, test, vi } from 'vitest'
import { useScoreLibrary } from '../../../composables/useScoreLibrary'
import { MemoryScoreDocumentStore } from '../../../shared/score-library/memoryScoreDocumentStore'
import { createScoreDocument } from '../../../shared/score-library/scoreDocument'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'

const stub_store = vi.hoisted(() => vi.fn())
mockNuxtImport('useScoreDocumentStore', () => stub_store)

function score(id: string, tempo: number) {
  const document = createScoreDocument({ id, title: 'Same title', now: new Date(tempo) })
  return {
    document: { ...document, draft: { tempo }, thumbnail: new Blob(['preview']) },
    source: buildAudioScoreFixture(),
  }
}

test('test_importScores_when_titles_repeat_then_prepends_in_file_order_and_preserves_all_drafts', async () => {
  // Arrange
  const store = new MemoryScoreDocumentStore()
  stub_store.mockResolvedValue(store)
  const existing = [score('older', 80), score('newer', 90)]
  await store.createMany(existing)
  const host = mount(defineComponent({ setup: () => useScoreLibrary(), render: () => null }))

  // Act
  await host.vm.importScores([score('first', 100), score('second', 110)])

  // Assert
  const ids = host.vm.scores.map(item => item.id)
  expect(ids).toEqual(['first', 'second', 'newer', 'older'])
  const saved = await Promise.all(ids.map(id => store.get(id)))
  expect(saved.map(item => item?.document.draft?.tempo)).toEqual([100, 110, 90, 80])
  expect(saved.slice(2)).toEqual([...existing].reverse())
  host.unmount()
})
