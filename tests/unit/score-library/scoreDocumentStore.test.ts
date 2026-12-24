import { expect, test, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { createScoreDocument, type ScoreDocumentStore } from '../../../shared/score-library/scoreDocument'
import { MemoryScoreDocumentStore } from '../../../shared/score-library/memoryScoreDocumentStore'
import { openIndexedDbScoreDocumentStore } from '../../../shared/score-library/indexedDbScoreDocumentStore'
import { buildAudioScoreFixture } from '../../fixtures/audioScore'

type StoreFactory = (now: () => Date) => Promise<ScoreDocumentStore>

const stores: [string, StoreFactory][] = [
  ['memory', async now => new MemoryScoreDocumentStore(now)],
  ['indexeddb', now => openIndexedDbScoreDocumentStore(new IDBFactory(), now)],
]
const lyrics = [[{ startBeat: 1, text: 'hello' }]]

function clock(...isoTimes: string[]): () => Date {
  let index = 0
  return () => new Date(isoTimes[Math.min(index++, isoTimes.length - 1)]!)
}

async function createStoreWithScore(factory: StoreFactory, now = clock('2026-12-11T10:00:00Z')) {
  const store = await factory(now)
  const document = createScoreDocument({ id: 'score-1', title: '楓', now: new Date('2026-12-11T09:00:00Z') })
  await store.create({ document, source: buildAudioScoreFixture(), audio: new Blob(['wav']) })
  return store
}

test.each(stores)('test_get_when_score_created_then_returns_document_and_source (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  const opened = await store.get('score-1')

  // Assert
  expect(opened?.document).toMatchObject({ id: 'score-1', title: '楓', revision: 0, edits: {}, draft: null })
  expect(opened?.source).toEqual(buildAudioScoreFixture())
})

test.each(stores)('test_get_when_score_missing_then_returns_null (%s)', async (_, factory) => {
  // Arrange
  const store = await factory(clock('2026-12-11T10:00:00Z'))

  // Act
  const opened = await store.get('missing')

  // Assert
  expect(opened).toBeNull()
})

test.each(stores)('test_list_when_scores_updated_at_different_times_then_orders_newest_first_without_edits (%s)', async (_, factory) => {
  // Arrange
  const store = await factory(clock('2026-12-11T10:00:00Z'))
  for (const [id, hour] of [['old', '08'], ['new', '09']]) {
    const document = createScoreDocument({ id: id!, title: id!, now: new Date(`2026-12-11T${hour}:00:00Z`) })
    await store.create({ document, source: buildAudioScoreFixture() })
  }
  await store.saveDraft('old', { lyrics }, 0)

  // Act
  const summaries = await store.list()

  // Assert
  expect(summaries.map(summary => [summary.id, summary.hasDraft])).toEqual([['old', true], ['new', false]])
  expect(summaries[0]).not.toHaveProperty('draft')
  expect(summaries[0]).not.toHaveProperty('edits')
})

test.each(stores)('test_saveDraft_when_draft_saved_then_keeps_saved_edits_and_updates_time (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  await store.saveDraft('score-1', { lyrics }, 0)

  // Assert
  const { document } = (await store.get('score-1'))!
  expect(document).toMatchObject({ draft: { lyrics }, edits: {}, revision: 0, updatedAt: '2026-12-11T10:00:00.000Z' })
})

test.each(stores)('test_save_when_revision_matches_then_stores_edits_and_clears_draft (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)
  await store.saveDraft('score-1', { lyrics }, 0)

  // Act
  const result = await store.save('score-1', { lyrics }, 0)

  // Assert
  expect(result).toEqual({ revision: 1 })
  expect((await store.get('score-1'))!.document).toMatchObject({ edits: { lyrics }, draft: null, revision: 1 })
})

test.each(stores)('test_save_when_revision_is_stale_then_returns_conflict_without_changes (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)
  await store.save('score-1', { lyrics }, 0)

  // Act
  const result = await store.save('score-1', { lyrics: [[]] }, 0)

  // Assert
  expect(result).toEqual({ conflict: true })
  expect((await store.get('score-1'))!.document).toMatchObject({ edits: { lyrics }, revision: 1 })
})

test.each(stores)('test_saveDraft_when_another_tab_saved_first_then_keeps_saved_version_without_draft (%s)', async (_, factory) => {
  // Arrange: this tab started editing at revision 0, then another tab saved revision 1.
  const store = await createStoreWithScore(factory)
  await store.save('score-1', { lyrics }, 0)

  // Act
  await store.saveDraft('score-1', { lyrics: [[]] }, 0)

  // Assert
  expect((await store.get('score-1'))!.document).toMatchObject({ edits: { lyrics }, draft: null, revision: 1 })
})

test.each(stores)('test_create_when_score_already_stored_then_keeps_stored_score (%s)', async (_, factory) => {
  // Arrange: another tab created the score first, then renamed and edited it.
  const store = await createStoreWithScore(factory)
  await store.rename('score-1', '楓 (Live)')
  await store.save('score-1', { lyrics }, 0)
  const late = createScoreDocument({ id: 'score-1', title: '楓', now: new Date('2026-12-11T11:00:00Z') })

  // Act
  await store.create({ document: late, source: { ...buildAudioScoreFixture(), title: 'late' }, audio: new Blob(['late']) })

  // Assert
  const opened = (await store.get('score-1'))!
  expect(opened.document).toMatchObject({ title: '楓 (Live)', edits: { lyrics }, revision: 1 })
  expect(opened.source.title).toBe('Audio Fixture')
  expect(await (await store.getAudio('score-1'))?.text()).toBe('wav')
})

test.each(stores)('test_saveView_when_transposed_then_stores_offset (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  await store.saveView('score-1', { transposeOffset: -2 })

  // Assert
  expect((await store.get('score-1'))!.document.view).toEqual({ transposeOffset: -2 })
})

test.each(stores)('test_rename_when_called_then_stores_title_and_updates_time (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  await store.rename('score-1', '楓 (Live)')

  // Assert
  const [summary] = await store.list()
  expect(summary).toMatchObject({ title: '楓 (Live)', updatedAt: '2026-12-11T10:00:00.000Z' })
})

test.each(stores)('test_setThumbnail_when_called_then_list_returns_thumbnail (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  await store.setThumbnail('score-1', new Blob(['png'], { type: 'image/png' }))

  // Assert
  const [summary] = await store.list()
  expect(await summary!.thumbnail?.text()).toBe('png')
})

test.each(stores)('test_remove_when_called_then_deletes_document_source_and_audio (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  await store.remove('score-1')

  // Assert
  expect(await store.get('score-1')).toBeNull()
  expect(await store.getAudio('score-1')).toBeNull()
  expect(await store.list()).toEqual([])
})

test.each(stores)('test_getAudio_when_created_with_audio_then_returns_audio (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)

  // Act
  const audio = await store.getAudio('score-1')

  // Assert
  expect(await audio?.text()).toBe('wav')
})

test.each(stores)('test_saveDraft_when_score_missing_then_rejects (%s)', async (_, factory) => {
  // Arrange
  const store = await factory(clock('2026-12-11T10:00:00Z'))

  // Act & Assert
  await expect(store.saveDraft('missing', null, 0)).rejects.toThrow('Score not found.')
})

test('test_create_when_a_write_fails_then_rejects_with_its_error (indexeddb)', async () => {
  // Arrange: a unique index stands in for a write the browser refuses, such as a full quota.
  const factory = new IDBFactory()
  const setup = factory.open('piano-accompaniment', 1)
  setup.onupgradeneeded = () => {
    const database = setup.result
    database.createObjectStore('documents', { keyPath: 'id' }).createIndex('title', 'title', { unique: true })
    database.createObjectStore('sources')
    database.createObjectStore('audio')
  }
  await new Promise(resolve => { setup.onsuccess = () => { setup.result.close(); resolve(undefined) } })
  const store = await openIndexedDbScoreDocumentStore(factory)
  const now = new Date('2026-12-11T09:00:00Z')
  await store.create({ document: createScoreDocument({ id: 'score-1', title: '楓', now }), source: buildAudioScoreFixture() })

  // Act
  const result = store.create({ document: createScoreDocument({ id: 'score-2', title: '楓', now }), source: buildAudioScoreFixture() })

  // Assert
  await expect(result).rejects.toMatchObject({ name: 'ConstraintError' })
})

test.each(stores)('test_createMany_when_second_id_exists_then_rolls_back_and_allows_retry (%s)', async (_, factory) => {
  // Arrange
  const store = await createStoreWithScore(factory)
  const input = (id: string) => ({
    document: createScoreDocument({ id, title: '楓', now: new Date() }),
    source: buildAudioScoreFixture(), audio: new Blob(['copy']),
  })

  // Act & Assert
  await expect(store.createMany([input('copy'), input('score-1')])).rejects.toThrow()
  expect(await store.get('copy')).toBeNull()
  expect(await store.getAudio('copy')).toBeNull()
  expect((await store.list()).map(score => score.id)).toEqual(['score-1'])
  await store.createMany([input('copy'), input('another')])
  await store.rename('copy', 'changed')
  expect((await store.get('another'))?.document.title).toBe('楓')
  expect(await store.list()).toHaveLength(3)
})

test('test_save_when_legacy_blobs_and_new_scores_coexist_then_preserves_both_recordings_and_the_cover', async () => {
  // Arrange
  const factory = new IDBFactory()
  const store = await openIndexedDbScoreDocumentStore(factory)
  const now = new Date('2026-12-11T09:00:00Z')
  const legacy = createScoreDocument({ id: 'old', title: 'Sonata', now })
  const request = factory.open('piano-accompaniment')
  await new Promise<void>((resolve, reject) => {
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const tx = request.result.transaction(['documents', 'sources', 'audio'], 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.objectStore('documents').add({ ...legacy, thumbnail: new Blob(['cover'], { type: 'image/png' }) })
      tx.objectStore('sources').add(buildAudioScoreFixture(), legacy.id)
      tx.objectStore('audio').add(new Blob(['original'], { type: 'audio/flac' }), legacy.id)
      request.result.close()
    }
  })

  // Act
  await store.save(legacy.id, { lyrics }, 0)
  await store.create({
    document: createScoreDocument({ id: 'new', title: 'Prelude', now }),
    source: buildAudioScoreFixture(), audio: new Blob(['new recording']),
  })

  // Assert
  const opened = await store.get(legacy.id)
  expect(opened?.document.edits).toEqual({ lyrics })
  expect(await opened?.document.thumbnail?.text()).toBe('cover')
  expect(await (await store.getAudio(legacy.id))?.text()).toBe('original')
  expect(await (await store.getAudio('new'))?.text()).toBe('new recording')
  expect(await store.list()).toHaveLength(2)
})

test('test_indexedDB_when_browser_rejects_blob_writes_then_round_trips_audio_and_thumbnail', async () => {
  // Arrange
  const store = await openIndexedDbScoreDocumentStore(new IDBFactory())
  const original = IDBObjectStore.prototype.put
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function(this: IDBObjectStore, value, ...keys) {
    if (value instanceof Blob || value.thumbnail instanceof Blob) throw new Error('Cannot store a Blob')
    return original.call(this, value, ...keys)
  })
  const document = createScoreDocument({ id: 'music', title: 'Sonata', now: new Date() })
  try {
    // Act
    await store.create({ document, source: buildAudioScoreFixture(), audio: new Blob(['music'], {type:'audio/flac'}) })
    await store.setThumbnail('music', new Blob(['cover'], {type:'image/png'}))
    await store.rename('music', 'Andante')
    const audio = await store.getAudio('music')
    // Assert
    expect(audio?.type).toBe('audio/flac')
    expect(await audio?.text()).toBe('music')
    expect(await (await store.list())[0]?.thumbnail?.text()).toBe('cover')
    expect((await store.get('music'))?.document.thumbnail?.type).toBe('image/png')
  } finally {
    put.mockRestore()
  }
})
