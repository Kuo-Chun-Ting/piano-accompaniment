export type Slots = (string | null)[]
/** Where songs lie in the room and where the user left off. It stays in this browser and is never exported. */
export type Places = {
  current?: string
  slots: Slots
  openedAt: Record<string, number>
  beats: Record<string, number>
  /** Practice bookmarks, as bar indexes. */
  ribbons: Record<string, number>
}

export const SLOT_COUNT = 3

export function emptyPlaces(): Places {
  return { slots: Array<null>(SLOT_COUNT).fill(null), openedAt: {}, beats: {}, ribbons: {} }
}

/** Undefined on a first visit, or when the stored text cannot be used. */
export function readPlaces(text: string | null): Places | undefined {
  let stored: unknown
  try { stored = JSON.parse(text ?? '') } catch { return }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return
  const { current, slots, openedAt, beats, ribbons } = stored as Record<string, unknown>
  const ids = Array.isArray(slots) ? slots : []
  return {
    current: typeof current === 'string' ? current : undefined,
    slots: Array.from({ length: SLOT_COUNT }, (_, i) => typeof ids[i] === 'string' ? ids[i] : null),
    openedAt: readNumbers(openedAt), beats: readNumbers(beats), ribbons: readNumbers(ribbons),
  }
}

function readNumbers(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {}
  return Object.fromEntries(Object.entries(value).filter(([, item]) => Number.isFinite(item)))
}

/** A book already beside the piano trades places. Otherwise the book there goes back to the shelf. */
export function placeBook(slots: Slots, id: string, index: number): Slots {
  const next = [...slots]
  const from = slots.indexOf(id)
  if (from >= 0) next[from] = slots[index] ?? null
  next[index] = id
  return next
}

export function forgetSong(places: Places, id: string): Places {
  const without = (values: Record<string, number>): Record<string, number> =>
    Object.fromEntries(Object.entries(values).filter(([key]) => key !== id))
  return {
    current: places.current === id ? undefined : places.current,
    slots: places.slots.map(slot => slot === id ? null : slot),
    openedAt: without(places.openedAt), beats: without(places.beats), ribbons: without(places.ribbons),
  }
}
