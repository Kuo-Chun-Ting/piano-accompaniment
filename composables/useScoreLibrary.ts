import { ScoreError, asScoreError } from '~/shared/score-library/scoreError'
import { analyzeScore, transposeVersion } from '~/shared/arrangement/transpose'
import { isMissingJobError } from '~/shared/audio-transcription/jobErrors'
import type { AudioScoreJob } from '~/shared/audio-transcription/job'
import {
  applyScoreEdits, createScoreDocument, mergeEdits, toScoreData, toScoreStorageError,
  type CreateScoreDocumentInput, type OpenedScoreDocument, type ScoreDocumentSummary, type ScoreEdits, type ScoreView,
} from '~/shared/score-library/scoreDocument'
import { createExampleId, type ScoreExample } from '~/shared/score-library/scoreExamples'
import { exportScoreFile, exportLibraryFile, importScoreFile, type ExportScore, type ScoreWithAudio } from '~/shared/score-library/scoreFile'
import { writeScoreIdToUrl } from '~/shared/ui/scoreUrl'
import type { ScoreData } from '~/shared/schemas/scoreData'

/** `data` is what the score page shows: the source with saved edits and local audio applied. */
export type OpenedScore = OpenedScoreDocument & { data: ScoreData }
type SucceededJob = AudioScoreJob & { result: ScoreData }

export function useScoreLibrary() {
  const apiUrl = useAudioScoreApiUrl()
  const scores = shallowRef<ScoreDocumentSummary[]>([])
  const opened = shallowRef<OpenedScore | null>(null)
  const persistent = ref(true)
  let audioUrl: string | undefined
  const pendingPreviews = new Set<string>()

  async function refresh(): Promise<void> {
    const store = await useScoreDocumentStore()
    persistent.value = store.persistent
    scores.value = await store.list()
    void drawMissingPreviews()
  }

  // A second import can add scores while the first batch is still drawing.
  async function drawMissingPreviews(): Promise<void> {
    const drawing = pendingPreviews.size > 0
    for (const score of scores.value) {
      if (!score.thumbnail) pendingPreviews.add(score.id)
    }
    if (drawing || !pendingPreviews.size) return

    const store = await useScoreDocumentStore()
    let drawn = false
    try {
      for (const id of pendingPreviews) {
        const found = await store.get(id)
        if (found && !found.document.thumbnail) drawn = await refreshThumbnail(id, toScoreData(found)) || drawn
        pendingPreviews.delete(id)
      }
    } finally {
      pendingPreviews.clear()
    }
    if (drawn) scores.value = await store.list()
  }

  async function open(id: string): Promise<boolean> {
    const store = await useScoreDocumentStore()
    const found = await store.get(id)
    if (!found) return false
    show(found, await store.getAudio(id))
    writeScoreIdToUrl(id)
    return true
  }

  async function openExample(example: ScoreExample): Promise<void> {
    const id = createExampleId(example.slug)
    if (await open(id)) return
    await addExample(example)
    if (!await open(id)) throw new Error('Could not open the example')
  }

  /** Puts an example on the shelf without opening it. */
  async function addExample({ slug }: ScoreExample): Promise<void> {
    const id = createExampleId(slug)
    const blob = await $fetch<Blob>(`/examples/${slug}.score.json`, { responseType: 'blob', retry: false, timeout: 30000 })
    const [score] = await importScoreFile(new File([blob], slug + '.score.json'))
    if (!score) throw new Error('Missing example score')
    const store = await useScoreDocumentStore()
    // A concurrent tab may have already added and edited this example.
    await store.create({ ...score, document: { ...score.document, id } }).catch(cause => {
      throw toScoreStorageError(cause)
    })
  }

  // Keep a failed save retryable without downloading the same piano track twice.
  const downloads = new WeakMap<SucceededJob, Blob>()

  async function createFromJob(job: SucceededJob): Promise<void> {
    const store = await useScoreDocumentStore()
    if (await store.get(job.id)) return refresh()
    let audio: Blob | undefined
    try {
      audio = await downloadJobAudio(job)
    } catch (cause) {
      // Another tab can save the score and remove the server copy mid-download.
      if (await store.get(job.id)) return refresh()
      if (isMissingJobError(cause)) throw cause
      throw new ScoreError('download')
    }

    const document = createScoreDocument({ id: job.id, title: job.result.title, now: new Date() })
    try {
      await store.create({ document, source: job.result, audio })
    } catch (cause) {
      throw toScoreStorageError(cause)
    }
    downloads.delete(job)
    void navigator.storage?.persist?.()
    scores.value = await store.list()
    void redrawThumbnail(document.id)
    void deleteServerJob(job.id)
  }

  async function downloadJobAudio(job: SucceededJob): Promise<Blob | undefined> {
    const { referenceAudio } = job.result
    if (!referenceAudio) return
    const cached = downloads.get(job)
    if (cached) return cached
    const audio = await $fetch<Blob>(apiUrl(referenceAudio.src), { responseType: 'blob' })
    downloads.set(job, audio)
    return audio
  }

  /** The browser now holds everything the score needs, so the server copy is no longer used. */
  async function deleteServerJob(id: string): Promise<void> {
    // A failed delete only leaves the job on the server.
    await $fetch(apiUrl(`/api/audio-scores/${id}`), { method: 'DELETE' }).catch(() => {})
  }

  async function importScores(batch: CreateScoreDocumentInput[]): Promise<void> {
    const store = await useScoreDocumentStore()
    // The shelf sorts by update time. Distinguish songs even within a single millisecond.
    const now = Date.now()
    const copies = batch.map((input, index) => {
      const time = new Date(now - index).toISOString()
      return { ...input, document: { ...input.document, createdAt: time, updatedAt: time } }
    })
    await store.createMany(copies).catch(cause => {
      const error = toScoreStorageError(cause)
      throw asScoreError(error, 'saveMany')
    })
    await refresh()
  }

  async function loadScore(id: string): Promise<OpenedScoreDocument> {
    const score = await (await useScoreDocumentStore()).get(id)
    if (!score) throw new ScoreError('notFound')
    return score
  }

  async function collectScore(id: string, editor?: { draft: ScoreEdits | null, view: ScoreView, revision: number }): Promise<ScoreWithAudio> {
    const { source, document } = await loadScore(id)
    if (editor && document.revision !== editor.revision) throw new ScoreError('conflict')
    const audio = await (await useScoreDocumentStore()).getAudio(id)
    return { source, document: { ...document, ...editor }, audio }
  }

  const exportScore: ExportScore = async (draft, view) => {
    const { id, revision } = requireOpened().document
    const score = await collectScore(id, { draft, view, revision })
    download(await exportScoreFile(score))
  }

  async function exportLibrary(entries: ScoreDocumentSummary[]): Promise<void> {
    download(await exportLibraryFile(entries, entry => collectScore(entry.id)))
  }

  async function exportCard(id: string, format: 'pdf' | 'score'): Promise<void> {
    if (import.meta.server) return
    if (format === 'score') return download(await exportScoreFile(await collectScore(id)))
    const found = await loadScore(id)
    const { draft, edits, view } = found.document
    const data = applyScoreEdits(toScoreData(found), draft ?? {})
    const key = analyzeScore(found.source.version, draft?.keySignature ?? edits.keySignature)
    const version = transposeVersion(data.version, view.transposeOffset, key)
    const { exportScoreAsPdf } = await import('~/shared/ui/scorePdf')
    await exportScoreAsPdf({ scoreTitle: data.title, tempo: data.tempo, version })
  }

  function download(file: File): void {
    const link = document.createElement('a')
    link.download = file.name
    link.href = URL.createObjectURL(file)
    link.click()
    requestAnimationFrame(() => URL.revokeObjectURL(link.href))
  }

  function close(): void {
    releaseAudio()
    opened.value = null
    writeScoreIdToUrl()
    void refresh()
  }

  async function remove(id: string): Promise<void> {
    const store = await useScoreDocumentStore()
    await store.remove(id)
    await refresh()
  }

  /** The preview shows the title, so it is drawn again. */
  async function rename(id: string, title: string): Promise<void> {
    const store = await useScoreDocumentStore()
    await store.rename(id, title)
    scores.value = await store.list()
    void redrawThumbnail(id)
  }

  async function saveScore(change: ScoreEdits): Promise<void> {
    const current = requireOpened()
    const store = await useScoreDocumentStore()
    const edits = mergeEdits(current.document.edits, change)
    const result = await store.save(current.document.id, edits, current.document.revision).catch(cause => {
      throw toScoreStorageError(cause)
    })
    if ('conflict' in result) throw new ScoreError('conflict')
    // `data` stays as opened: the score page already shows the saved edits, and a new `data` would reset it.
    const { title = current.document.title, ...notation } = edits
    opened.value = { ...current, document: { ...current.document, title, edits: notation, draft: null, revision: result.revision } }
    void refreshThumbnail(current.document.id, toScoreData(opened.value))
  }

  async function saveDraft(draft: ScoreEdits | null): Promise<void> {
    const current = requireOpened()
    const store = await useScoreDocumentStore()
    // A failed autosave only loses the draft; Save reports storage problems.
    await store.saveDraft(current.document.id, draft, current.document.revision).catch(() => {})
  }

  async function saveTransposeOffset(transposeOffset: number): Promise<void> {
    const current = requireOpened()
    const store = await useScoreDocumentStore()
    await store.saveView(current.document.id, { transposeOffset }).catch(() => {})
  }

  /** Draws from the stored score, which another tab may have renamed or edited. */
  async function redrawThumbnail(id: string): Promise<void> {
    const store = await useScoreDocumentStore()
    const found = await store.get(id)
    if (found && await refreshThumbnail(id, toScoreData(found))) scores.value = await store.list()
  }

  onBeforeUnmount(releaseAudio)

  return {
    scores, opened, persistent, refresh, loadScore, open, openExample, addExample, close, remove, rename, createFromJob,
    importScores, exportScore, exportCard, exportLibrary, download, saveScore, saveDraft, saveTransposeOffset,
  }

  function show(found: OpenedScoreDocument, audio: Blob | null): void {
    releaseAudio()
    const data = toScoreData(found)
    if (audio && data.referenceAudio) {
      audioUrl = URL.createObjectURL(audio)
      data.referenceAudio = { ...data.referenceAudio, src: audioUrl }
    }
    opened.value = { ...found, data }
  }

  function releaseAudio(): void {
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    audioUrl = undefined
  }

  function requireOpened(): OpenedScore {
    if (!opened.value) throw new Error('No score is open.')
    return opened.value
  }
}

async function refreshThumbnail(id: string, data: ScoreData): Promise<boolean> {
  // Drawing needs the browser; the guard also keeps the renderer out of the server bundle.
  if (import.meta.server) return false
  try {
    await whenPageVisible()
    const { renderScoreThumbnail } = await import('~/shared/ui/scoreThumbnail')
    const thumbnail = await renderScoreThumbnail({ scoreTitle: data.title, tempo: data.tempo, version: data.version })
    await (await useScoreDocumentStore()).setThumbnail(id, thumbnail)
    return true
  } catch {
    // The shelf shows a blank page when a preview cannot be drawn.
    return false
  }
}

/** Score layout waits for animation frames, which browsers pause while the page is hidden. */
function whenPageVisible(): Promise<void> {
  if (document.visibilityState === 'visible') return Promise.resolve()
  return new Promise((resolve) => {
    document.addEventListener('visibilitychange', function onChange() {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', onChange)
      resolve()
    })
  })
}
