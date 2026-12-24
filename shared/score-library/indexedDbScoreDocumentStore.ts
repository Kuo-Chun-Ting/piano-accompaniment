import {
  saveScoreDraft, saveScoreEdits, scoreNotFound, sortNewestFirst, summarizeScoreDocument, updateScoreDocument,
  type CreateScoreDocumentInput, type OpenedScoreDocument, type SaveScoreEditsResult, type ScoreDocument,
  type ScoreDocumentStore, type ScoreDocumentSummary, type ScoreEdits, type ScoreView,
} from './scoreDocument'
import type { ScoreData } from '../schemas/scoreData'

const DATABASE_NAME = 'piano-accompaniment'
const DATABASE_VERSION = 1
const DOCUMENTS = 'documents'
const SOURCES = 'sources'
const AUDIO = 'audio'

// WebKit can open a database and still refuse Blob writes. Keep old recordings readable.
type ClipBytes = { bytes: ArrayBuffer, type: string }
type SavedDocument = Omit<ScoreDocument,'thumbnail'> & { thumbnail?: Blob | ClipBytes }
async function pack(file: Blob): Promise<ClipBytes> {
  return { bytes: await file.arrayBuffer(), type: file.type }
}
function unpack(file: Blob | ClipBytes): Blob {
  return file instanceof Blob ? file : new Blob([file.bytes], { type: file.type })
}
function unpackDocument({thumbnail, ...doc}: SavedDocument): ScoreDocument {
  return thumbnail ? { ...doc, thumbnail: unpack(thumbnail) } : doc
}
async function packInput({document, audio, source}: CreateScoreDocumentInput) {
  // Finish reading files before starting the transaction.
  const saved = document.thumbnail ? {...document, thumbnail: await pack(document.thumbnail)} : document
  return { document: saved, audio: audio ? await pack(audio) : undefined, source }
}

export async function openIndexedDbScoreDocumentStore(
  factory: IDBFactory, now: () => Date = () => new Date(),
): Promise<IndexedDbScoreDocumentStore> {
  const request = factory.open(DATABASE_NAME, DATABASE_VERSION)
  request.onupgradeneeded = () => {
    const database = request.result
    database.createObjectStore(DOCUMENTS, { keyPath: 'id' })
    database.createObjectStore(SOURCES)
    database.createObjectStore(AUDIO)
  }
  return new IndexedDbScoreDocumentStore(await settle(request), now)
}

export class IndexedDbScoreDocumentStore implements ScoreDocumentStore {
  readonly persistent = true

  constructor(private readonly database: IDBDatabase, private readonly now: () => Date) {}

  async list(): Promise<ScoreDocumentSummary[]> {
    const documents = await settle<SavedDocument[]>(this.objectStore(DOCUMENTS, 'readonly').getAll())
    return sortNewestFirst(documents.map(doc => summarizeScoreDocument(unpackDocument(doc))))
  }

  async get(id: string): Promise<OpenedScoreDocument | null> {
    const transaction = this.database.transaction([DOCUMENTS, SOURCES], 'readonly')
    const [document, source] = await Promise.all([
      settle<SavedDocument | undefined>(transaction.objectStore(DOCUMENTS).get(id)),
      settle<ScoreData | undefined>(transaction.objectStore(SOURCES).get(id)),
    ])
    return document && source ? { document: unpackDocument(document), source } : null
  }

  async create(entry: CreateScoreDocumentInput): Promise<void> {
    const input = await packInput(entry)
    const transaction = this.database.transaction([DOCUMENTS, SOURCES, AUDIO], 'readwrite')
    const done = complete(transaction)
    // Checked in the same transaction, so two tabs creating the same score cannot both write.
    const stored = await settle(transaction.objectStore(DOCUMENTS).getKey(input.document.id))
    if (stored === undefined) {
      transaction.objectStore(DOCUMENTS).put(input.document)
      transaction.objectStore(SOURCES).put(input.source, input.document.id)
      if (input.audio) transaction.objectStore(AUDIO).put(input.audio, input.document.id)
    }
    await done
  }

  async createMany(entries: CreateScoreDocumentInput[]): Promise<void> {
    const inputs = await Promise.all(entries.map(packInput))
    const transaction = this.database.transaction([DOCUMENTS, SOURCES, AUDIO], 'readwrite')
    const done = complete(transaction)
    try {
      for (const { document, source, audio } of inputs) {
        transaction.objectStore(DOCUMENTS).add(document)
        transaction.objectStore(SOURCES).add(source, document.id)
        if (audio) transaction.objectStore(AUDIO).add(audio, document.id)
      }
    } catch (cause) {
      // A synchronous clone error doesn't trigger IndexedDB's automatic rollback.
      transaction.abort()
      await done.catch(() => {})
      throw cause
    }
    await done
  }

  async saveDraft(id: string, draft: ScoreEdits | null, expectedRevision: number): Promise<void> {
    await this.update(id, document => saveScoreDraft(document, draft, expectedRevision, this.now()))
  }

  async saveView(id: string, view: ScoreView): Promise<void> {
    await this.update(id, document => updateScoreDocument(document, { view }, this.now()))
  }

  async save(id: string, edits: ScoreEdits, expectedRevision: number): Promise<SaveScoreEditsResult> {
    const saved = await this.update(id, document => saveScoreEdits(document, edits, expectedRevision, this.now()))
    return saved ? { revision: saved.revision } : { conflict: true }
  }

  async rename(id: string, title: string): Promise<void> {
    await this.update(id, document => updateScoreDocument(document, { title }, this.now()))
  }

  async setThumbnail(id: string, thumbnail: Blob): Promise<void> {
    const bytes = await pack(thumbnail)
    await this.update(id, document => document, bytes)
  }

  async remove(id: string): Promise<void> {
    const transaction = this.database.transaction([DOCUMENTS, SOURCES, AUDIO], 'readwrite')
    for (const name of [DOCUMENTS, SOURCES, AUDIO]) transaction.objectStore(name).delete(id)
    await complete(transaction)
  }

  async getAudio(id: string): Promise<Blob | null> {
    const audio = await settle<Blob | ClipBytes | undefined>(this.objectStore(AUDIO, 'readonly').get(id))
    return audio ? unpack(audio) : null
  }

  private objectStore(name: string, mode: IDBTransactionMode): IDBObjectStore {
    return this.database.transaction(name, mode).objectStore(name)
  }

  /** Reads and writes in one transaction, so a revision check cannot interleave with another tab's save. */
  private async update(id: string, change: (document: ScoreDocument) => ScoreDocument | null, thumbnail?: ClipBytes): Promise<ScoreDocument | null> {
    const transaction = this.database.transaction(DOCUMENTS, 'readwrite')
    const documents = transaction.objectStore(DOCUMENTS)
    const document = await settle<SavedDocument | undefined>(documents.get(id))
    if (!document) {
      transaction.abort()
      throw scoreNotFound()
    }
    const next = change(unpackDocument(document))
    if (next) documents.put({ ...next, thumbnail: thumbnail ?? document.thumbnail })
    await complete(transaction)
    return next
  }
}

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** A failed request aborts its transaction; the error is set only by then, so wait for the abort. */
function complete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}
