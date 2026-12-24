import { BEAT_EPSILON } from '../arrangement/scoreTimeline'
import { keyX, type Hole, type KeyRange } from './rollNotes'

export type KeyMark = Pick<Hole, 'midi' | 'staff'>
/** Part of the keyboard on a narrow screen, counted in white keys from A0. */
export type KeyWindow = { start: number, whites: number }

/** All 88 keys, from A0 to C8. */
export const FULL_RANGE: KeyRange = { low: 21, high: 108, whites: 52 }
export const MIDDLE_C = 60

const BEATS_PER_BAR = 4
const OCTAVE_WHITES = 7
const SMALLEST_WINDOW = 3 * OCTAVE_WHITES
/** Bare paper between two holes, in beats. A repeated key comes up for the same time. */
export const HOLE_GAP = 0.13
/** Notes further away than this are not worth reaching for yet. */
const LOOKAHEAD_BEATS = 4
export { BEAT_EPSILON }

export function soundingAt(holes: Hole[], beat: number): Hole[] {
  const at = beat + BEAT_EPSILON
  return holes.filter(hole => hole.start <= at && at < hole.end)
}

/**
 * A repeated key comes up before it goes down again, although its sound goes on until the next attack.
 * `passed` adds the presses that fast paper has just left behind.
 */
export function pressedAt(holes: Hole[], beat: number, passed: Hole[] = []): Hole[] {
  const repeats = (hole: Hole): boolean => holes.some(next => next.midi === hole.midi && next.start === hole.end)
  const pressed = soundingAt(holes, beat).filter(hole => hole.end - beat > HOLE_GAP || !repeats(hole))
  return [...pressed, ...passed.filter(hole => !pressed.some(({ id }) => id === hole.id))]
}

/** The next keys to press together. Leave `beat` out before the song has started. */
export function upcomingAfter(holes: Hole[], beat = -1): Hole[] {
  const later = holes.filter(hole => hole.start > beat + BEAT_EPSILON)
  const next = Math.min(...later.map(hole => hole.start))
  if (next - beat > LOOKAHEAD_BEATS) return []
  return later.filter(hole => hole.start === next)
}

/** Left edge of a key in white keys from A0. */
export function keyLeft(midi: number, width = 1): number {
  return keyX(midi, FULL_RANGE) + FULL_RANGE.whites / 2 - width / 2
}

/** Shows this bar and the next one. It only moves when a note would fall outside. */
export function keyWindow(holes: Hole[], bar: number, previous?: KeyWindow): KeyWindow {
  const from = bar * BEATS_PER_BAR
  const near = holes.filter(hole => hole.start < from + 2 * BEATS_PER_BAR && hole.end > from)
  const pitches = near.length ? near.map(hole => hole.midi) : [MIDDLE_C]
  if (!near.length && previous) return previous
  const low = keyLeft(Math.min(...pitches))
  const high = keyLeft(Math.max(...pitches)) + 1
  const needed = Math.ceil((high - low + 2) / OCTAVE_WHITES) * OCTAVE_WHITES
  const whites = Math.min(FULL_RANGE.whites, Math.max(SMALLEST_WINDOW, needed))
  if (previous?.whites === whites && previous.start <= low && high <= previous.start + whites) return previous
  const start = Math.round((low + high - whites) / 2)
  return { start: Math.min(FULL_RANGE.whites - whites, Math.max(0, start)), whites }
}
