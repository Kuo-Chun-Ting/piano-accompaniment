import type { Hole } from './rollNotes'

export type Strip = { treble: string, bass: string }

const GAP = 0.4
const TOP = 10
const DEPTH = 80

export function findScores<T extends { title: string }>(scores: T[], query: string): T[] {
  const wanted = normalize(query.trim())
  return scores.filter(score => normalize(score.title).includes(wanted))
}

export type ShelfOrder = 'recent' | 'title'
/** A song that was never opened counts from its last change. */
export function sortScores<T extends { id: string, title: string, updatedAt: string }>(
  scores: T[], order: ShelfOrder, openedAt: Record<string, number>, locale: string,
): T[] {
  const time = (score: T): number => openedAt[score.id] ?? Date.parse(score.updatedAt)
  return [...scores].sort((a, b) => order === 'title' ? a.title.localeCompare(b.title, locale) : time(b) - time(a))
}

/** Accents, case and full-width letters do not matter when looking for a title. */
function normalize(text: string): string {
  return text.normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()
}

/** The whole song as SVG paths in a 100 × 100 box. Time runs right and pitch runs up. */
export function readStrip(holes: Hole[], beats: number): Strip {
  const pitches = holes.map(hole => hole.midi)
  const low = Math.min(...pitches)
  const span = Math.max(1, Math.max(...pitches) - low)
  const draw = (staff: Hole['staff']): string => holes.filter(hole => hole.staff === staff).map(hole => {
    const from = hole.start / beats * 100
    const to = Math.max(from + GAP, hole.end / beats * 100 - GAP)
    return `M${round(from)} ${round(TOP + DEPTH * (1 - (hole.midi - low) / span))}H${round(to)}`
  }).join('')
  return { treble: draw('treble'), bass: draw('bass') }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
