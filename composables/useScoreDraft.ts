import type { ScoreLyricCue } from '~/shared/arrangement/types'
import type { ErrorCode } from '~/shared/ui/language'
import { areLyricsEqual, normalizeLyrics } from '~/shared/arrangement/lyrics'
import { asScoreError } from '~/shared/score-library/scoreError'
import { mergeEdits, type ScoreEdits } from '~/shared/score-library/scoreDocument'

type Lyrics = ScoreLyricCue[][]
type Draft = ScoreEdits & { lyrics: Lyrics }
export type SaveScore = (edits: ScoreEdits) => Promise<void>

export function useScoreDraft() {
  const editing = ref(false)
  const saving = ref(false)
  const error = ref<ErrorCode | ''>('')
  const saved = shallowRef<Draft | null>(null)
  const draft = shallowRef<Draft>({ lyrics: [] })
  const history = shallowRef<Draft[]>([])
  const cursor = ref(0)
  const canUndo = computed(() => cursor.value > 0)
  const canRedo = computed(() => cursor.value + 1 < history.value.length)

  const dirty = computed(() => {
    const initial = history.value[0]
    if (!initial) return false
    const { lyrics, ...edits } = draft.value
    const { lyrics: previous, ...baseline } = initial
    return !areLyricsEqual(lyrics, previous) || JSON.stringify(edits) !== JSON.stringify(baseline)
  })

  function begin(lyrics: Lyrics): void {
    draft.value = saved.value ?? { lyrics: normalizeLyrics(lyrics) }
    history.value = [draft.value]
    cursor.value = 0
    error.value = ''
    editing.value = true
  }

  function change(edits: ScoreEdits): void {
    if (!editing.value || saving.value) return
    const next = mergeEdits(draft.value, edits) as Draft
    history.value = [...history.value.slice(0, cursor.value + 1), next]
    cursor.value++
    draft.value = next
  }

  function step(direction: -1 | 1): void {
    const next = history.value[cursor.value + direction]
    if (!next || saving.value) return
    cursor.value += direction
    draft.value = next
  }

  function close(): void {
    editing.value = false
    history.value = []
    draft.value = { lyrics: [] }
    cursor.value = 0
    error.value = ''
  }

  async function finish(persist: SaveScore): Promise<void> {
    if (saving.value) return
    if (!dirty.value) return close()
    saving.value = true
    error.value = ''
    try {
      await persist(draft.value)
      saved.value = draft.value
      close()
    } catch (cause) {
      error.value = asScoreError(cause, 'save').code
    } finally {
      saving.value = false
    }
  }

  return { editing, saving, saved, draft, error, canUndo, canRedo, dirty, begin, change, step, close, finish }
}
