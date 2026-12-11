import type { ScoreDocumentStore } from '~/shared/score-library/scoreDocument'
import { openIndexedDbScoreDocumentStore } from '~/shared/score-library/indexedDbScoreDocumentStore'
import { MemoryScoreDocumentStore } from '~/shared/score-library/memoryScoreDocumentStore'

let opening: Promise<ScoreDocumentStore> | undefined

/** One store per page; falls back to memory when the browser refuses IndexedDB. */
export function useScoreDocumentStore(): Promise<ScoreDocumentStore> {
  opening ??= openScoreDocumentStore()
  return opening
}

async function openScoreDocumentStore(): Promise<ScoreDocumentStore> {
  try {
    return await openIndexedDbScoreDocumentStore(indexedDB)
  } catch {
    return new MemoryScoreDocumentStore()
  }
}
