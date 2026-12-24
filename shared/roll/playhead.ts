import type { PlaybackPosition } from '../audio/playbackSchedule'

/** A beat of the song and where it is drawn on its row. */
export type Anchor = { beat: number, x: number }
/** `left` is where notes may begin, after any clef and signature. */
export type BarBox = { start: number, left: number, right: number }

const BEATS_PER_BAR = 4

export function positionBeat({ measureIndex, measureProgress }: Pick<PlaybackPosition, 'measureIndex' | 'measureProgress'>): number {
  return (measureIndex + measureProgress) * BEATS_PER_BAR
}

/** One place per beat, so the line passes a chord as a whole. */
export function readAnchors(heads: Anchor[], bars: BarBox[]): Anchor[] {
  const columns = new Map<number, number[]>()
  for (const { beat, x } of heads) columns.set(beat, [...columns.get(beat) ?? [], x])
  const anchors = [...columns].map(([beat, xs]) => ({ beat, x: columnX(xs) }))
  for (const bar of bars) if (!columns.has(bar.start)) anchors.push({ beat: bar.start, x: bar.left })
  const last = bars.at(-1)
  if (last) anchors.push({ beat: last.start + BEATS_PER_BAR, x: last.right })
  return anchors.sort((a, b) => a.beat - b.beat)
}

/** Heads pushed aside by a neighbouring note are the exception, so the most common place wins. */
function columnX(xs: number[]): number {
  const count = (x: number): number => xs.filter(other => Math.abs(other - x) < 1).length
  return xs.reduce((best, x) => count(x) > count(best) || (count(x) === count(best) && x < best) ? x : best)
}

export function beatToX(anchors: Anchor[], beat: number): number {
  return between(anchors.map(({ beat, x }) => [beat, x]), beat)
}
export function xToBeat(anchors: Anchor[], x: number): number {
  return between(anchors.map(({ beat, x }) => [x, beat]), x)
}

function between(points: [from: number, to: number][], value: number): number {
  const next = points.findIndex(([from]) => from >= value)
  if (next < 0) return points.at(-1)?.[1] ?? 0
  const [from, to] = points[next]!
  if (next === 0 || from === value) return to
  const [previousFrom, previousTo] = points[next - 1]!
  return previousTo + (to - previousTo) * (value - previousFrom) / (from - previousFrom)
}
