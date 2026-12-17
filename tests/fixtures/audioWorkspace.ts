import { afterEach, beforeEach, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import AudioScoreWorkspace from '../../components/AudioScoreWorkspace.vue'
import { MemoryScoreDocumentStore } from '../../shared/score-library/memoryScoreDocumentStore'
import { createScoreDocument } from '../../shared/score-library/scoreDocument'
import { buildAudioScoreFixture } from './audioScore'

export function trackJob(id: string, acceptedAt = Date.now()): void {
  localStorage.setItem('audio-score-job', JSON.stringify({ id, acceptedAt }))
}

export function trackedId(): string | null {
  return JSON.parse(localStorage.getItem('audio-score-job') ?? 'null')?.id ?? null
}

export const mock_fetch = vi.fn()
mockNuxtImport('useScoreDocumentStore', () => () => Promise.resolve(store))
vi.mock('../../shared/ui/scoreThumbnail', () => ({ renderScoreThumbnail: vi.fn().mockResolvedValue(new Blob(['png'])) }))
export let store: MemoryScoreDocumentStore
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  store = new MemoryScoreDocumentStore()
  // Simulate a shared shelf unless this test explicitly exercises memory-only fallback.
  Object.defineProperty(store, 'persistent', { value: true, configurable: true })
  vi.stubGlobal('$fetch', mock_fetch)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:audio')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  mock_fetch.mockReset()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const stub_result = {
  name: 'ArrangementGrid',
  props: ['data', 'saveScore', 'scoreDraft', 'transposeOffset'],
  emits: ['draftChange', 'transpose'],
  template: '<div class="result-stub"><slot name="navigation" :disabled="false" /></div>',
}

export async function mountAudio(): Promise<VueWrapper> {
  const wrapper = await mountSuspended(AudioScoreWorkspace, { global: { stubs: { ArrangementGrid: stub_result, AudioFilePreview: true } } })
  await flushPromises()
  return wrapper
}

export async function storeScore(id = 'score-1', title = '楓'): Promise<void> {
  const document = createScoreDocument({ id, title, now: new Date() })
  await store.create({ document, source: { ...buildAudioScoreFixture(), title }, audio: new Blob(['wav']) })
}

export async function chooseFile(wrapper: VueWrapper, name: string): Promise<void> {
  if (wrapper.find('.new-score').exists() && !wrapper.find('.file-picker').exists()) await wrapper.get('.new-score').trigger('click')
  const input = wrapper.get('input[accept*=wav]')
  Object.defineProperty(input.element, 'files', { value: [new File(['RIFF0000WAVEtest'], name)], configurable: true })
  await input.trigger('change')
  await flushPromises()
}
