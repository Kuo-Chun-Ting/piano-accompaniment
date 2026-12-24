import { readLocal, writeLocal } from '~/shared/roll/localState'
import { emptyPlaces, forgetSong, readPlaces, type Slots } from '~/shared/roll/rollPlaces'

const STORAGE_KEY = 'studio-places'

/** Books and bookmarks persist. Playback positions belong to the current visit. */
export function useRollPlaces() {
  const places = ref(emptyPlaces())
  const firstVisit = ref(false)

  function load(): void {
    const stored = readPlaces(readLocal(STORAGE_KEY))
    firstVisit.value = !stored
    if (stored) places.value = { ...stored, beats: {} }
  }
  function save(): void {
    writeLocal(STORAGE_KEY, JSON.stringify({ ...places.value, beats: {} }))
  }

  /** Opening a song in any view puts it on the stand. */
  function stand(id: string): void {
    places.value.current = id
    places.value.openedAt[id] = Date.now()
    save()
  }
  function arrange(slots: Slots): void {
    places.value.slots = slots
    save()
  }
  function rest(id: string, beat: number): void {
    places.value.beats[id] = beat
  }
  function mark(id: string, bar: number | undefined): void {
    if (bar === undefined) delete places.value.ribbons[id]
    else places.value.ribbons[id] = bar
    save()
  }
  function forget(id: string): void {
    places.value = forgetSong(places.value, id)
    save()
  }

  return { places, firstVisit, load, stand, arrange, rest, mark, forget }
}
