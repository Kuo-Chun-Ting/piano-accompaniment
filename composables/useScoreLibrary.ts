import type { AudioScoreJob } from '~/shared/audio-transcription/job'
import {
  createScoreDocument, mergeEdits, type ScoreEdits, ScoreStorageError, toScoreData, toScoreStorageError,
  type OpenedScoreDocument, type ScoreDocumentSummary,
} from '~/shared/score-library/scoreDocument'
import { writeScoreIdToUrl } from '~/shared/ui/scoreUrl'
import type { ViewerScoreData } from '~/tools/audio-score-viewer/viewerData'

/** `data` is what the score page shows: the source with saved edits and local audio applied. */
export type OpenedScore = OpenedScoreDocument & { data: ViewerScoreData }
type SucceededJob = AudioScoreJob & { result: ViewerScoreData }

const CONFLICT_MESSAGE = 'Score changed in another tab. Reload to see the saved version.'

export function useScoreLibrary() {
  const scores = shallowRef<ScoreDocumentSummary[]>([])
  const opened = shallowRef<OpenedScore | null>(null)
  const persistent = ref(true)
  let audioUrl: string | undefined
  let drawingPreviews = false

  async function refresh(): Promise<void> {
    const store = await useScoreDocumentStore()
    persistent.value = store.persistent
    scores.value = await store.list()
    void drawMissingPreviews()
  }

  /** Previews are drawn after the score opens, so leaving early can leave one missing; draw it on the shelf. */
  async function drawMissingPreviews(): Promise<void> {
    if (drawingPreviews) return
    drawingPreviews = true
    const store = await useScoreDocumentStore()
    let drawn = false
    for (const score of scores.value.filter(score => !score.thumbnail)) {
      const found = await store.get(score.id)
      if (found) drawn = await refreshThumbnail(score.id, toScoreData(found)) || drawn
    }
    if (drawn) scores.value = await store.list()
    drawingPreviews = false
  }

  async function open(id: string): Promise<boolean> {
    const store = await useScoreDocumentStore()
    const found = await store.get(id)
    if (!found) return false
    show(found, await store.getAudio(id))
    writeScoreIdToUrl(id)
    return true
  }

  async function createFromJob(job: SucceededJob): Promise<void> {
    const store = await useScoreDocumentStore()
    const document = createScoreDocument({ id: job.id, title: job.result.title, now: new Date() })
    const audio = await downloadAudio(job.result)
    try {
      await store.create({ document, source: job.result, audio })
    } catch (cause) {
      throw toScoreStorageError(cause)
    }
    void navigator.storage?.persist?.()
    scores.value = await store.list()
    void redrawThumbnail(document.id)
    void deleteServerJob(job.id)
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
    if ('conflict' in result) throw new ScoreStorageError(CONFLICT_MESSAGE)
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

  return { scores, opened, persistent, refresh, open, createFromJob, close, remove, rename, saveScore, saveDraft, saveTransposeOffset }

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

async function downloadAudio(data: ViewerScoreData): Promise<Blob | undefined> {
  if (!data.referenceAudio) return undefined
  return await $fetch<Blob>(data.referenceAudio.src, { responseType: 'blob' })
}

/** The browser now holds everything the score needs, so the server copy is no longer used. */
async function deleteServerJob(id: string): Promise<void> {
  // A failed delete only leaves the job on the server.
  await $fetch(`/api/audio-scores/${id}`, { method: 'DELETE' }).catch(() => {})
}

async function refreshThumbnail(id: string, data: ViewerScoreData): Promise<boolean> {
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
