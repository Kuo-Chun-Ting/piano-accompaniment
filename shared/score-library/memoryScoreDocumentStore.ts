import {
  saveScoreDraft, saveScoreEdits, scoreNotFound, sortNewestFirst, summarizeScoreDocument, updateScoreDocument,
  type CreateScoreDocumentInput, type OpenedScoreDocument, type SaveScoreEditsResult, type ScoreDocument,
  type ScoreDocumentStore, type ScoreDocumentSummary, type ScoreEdits, type ScoreView,
} from './scoreDocument'

type MemoryRecord = CreateScoreDocumentInput

/** Used when the browser refuses storage; scores last until the tab closes. */
export class MemoryScoreDocumentStore implements ScoreDocumentStore {
  readonly persistent = false
  private readonly records = new Map<string, MemoryRecord>()

  constructor(private readonly now: () => Date = () => new Date()) {}

  async list(): Promise<ScoreDocumentSummary[]> {
    return sortNewestFirst([...this.records.values()].map(record => summarizeScoreDocument(record.document)))
  }

  async get(id: string): Promise<OpenedScoreDocument | null> {
    const record = this.records.get(id)
    return record ? { document: copyDocument(record.document), source: structuredClone(record.source) } : null
  }

  async create(input: CreateScoreDocumentInput): Promise<void> {
    if (this.records.has(input.document.id)) return
    await this.createMany([input])
  }

  async createMany(inputs: CreateScoreDocumentInput[]): Promise<void> {
    const batch = new Map<string, MemoryRecord>()
    for (const { document, source, audio } of inputs) {
      if (this.records.has(document.id) || batch.has(document.id)) throw new Error('Duplicate score ID.')
      batch.set(document.id, { document: copyDocument(document), source: structuredClone(source), audio })
    }
    for (const [id, record] of batch) this.records.set(id, record)
  }

  async saveDraft(id: string, draft: ScoreEdits | null, expectedRevision: number): Promise<void> {
    const saved = saveScoreDraft(this.require(id).document, structuredClone(draft), expectedRevision, this.now())
    if (saved) this.update(id, () => saved)
  }

  async saveView(id: string, view: ScoreView): Promise<void> {
    this.update(id, document => updateScoreDocument(document, { view: structuredClone(view) }, this.now()))
  }

  async save(id: string, edits: ScoreEdits, expectedRevision: number): Promise<SaveScoreEditsResult> {
    const saved = saveScoreEdits(this.require(id).document, structuredClone(edits), expectedRevision, this.now())
    if (!saved) return { conflict: true }
    this.update(id, () => saved)
    return { revision: saved.revision }
  }

  async rename(id: string, title: string): Promise<void> {
    this.update(id, document => updateScoreDocument(document, { title }, this.now()))
  }

  async setThumbnail(id: string, thumbnail: Blob): Promise<void> {
    this.update(id, document => ({ ...document, thumbnail }))
  }

  async remove(id: string): Promise<void> {
    this.records.delete(id)
  }

  async getAudio(id: string): Promise<Blob | null> {
    return this.records.get(id)?.audio ?? null
  }

  private require(id: string): MemoryRecord {
    const record = this.records.get(id)
    if (!record) throw scoreNotFound()
    return record
  }

  private update(id: string, change: (document: ScoreDocument) => ScoreDocument): void {
    const record = this.require(id)
    this.records.set(id, { ...record, document: change(record.document) })
  }
}

/** Copies like IndexedDB does, so callers cannot mutate stored data and Vue proxies fail the same way. */
function copyDocument(document: ScoreDocument): ScoreDocument {
  const { thumbnail, ...rest } = document
  return { ...structuredClone(rest), ...(thumbnail && { thumbnail }) }
}
