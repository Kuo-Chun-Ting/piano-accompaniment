import type { ScoreLyricCue } from '~/shared/arrangement/types'
import { areLyricsEqual, normalizeLyrics } from '~/shared/arrangement/lyrics'
import { ScoreStorageError } from '~/shared/score-library/scoreDocument'

type Lyrics = ScoreLyricCue[][]
export type SaveLyrics = (lyrics: Lyrics) => Promise<void>

export function useLyricDraft() {
  const editing = ref(false)
  const saving = ref(false)
  const error = ref('')
  const saved = shallowRef<Lyrics | null>(null)
  const draft = shallowRef<Lyrics>([])
  const history = shallowRef<Lyrics[]>([])
  const cursor = ref(0)
  const canUndo = computed(() => cursor.value > 0)
  const canRedo = computed(() => cursor.value + 1 < history.value.length)

  const dirty = computed(() => !!history.value[0] && !areLyricsEqual(draft.value, history.value[0]))

  function begin(lyrics: Lyrics) {
    draft.value = saved.value ?? normalizeLyrics(lyrics)
    history.value = [draft.value]
    cursor.value = 0
    error.value = ''
    editing.value = true
  }

  function change(next: Lyrics) {
    if (!editing.value || saving.value) return
    history.value = [...history.value.slice(0, cursor.value + 1), next]
    cursor.value++
    draft.value = next
  }

  function step(direction: -1 | 1) {
    const next = history.value[cursor.value + direction]
    if (!next || saving.value) return
    cursor.value += direction
    draft.value = next
  }

  function close() {
    editing.value = false
    history.value = []
    draft.value = []
    cursor.value = 0
    error.value = ''
  }

  async function finish(persist: SaveLyrics) {
    if (saving.value) return
    if (!dirty.value) return close()
    saving.value = true
    error.value = ''
    try {
      await persist(draft.value)
      saved.value = draft.value
      close()
    } catch (cause) {
      error.value = cause instanceof ScoreStorageError ? cause.message : 'Could not save lyrics. Try again.'
    } finally {
      saving.value = false
    }
  }

  return { editing, saving, saved, draft, error, canUndo, canRedo, dirty, begin, change, step, close, finish }
}
