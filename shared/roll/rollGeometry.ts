import { FULL_RANGE, HOLE_GAP, keyLeft } from './keyboard'
import { isBlack, type Hole } from './rollNotes'

export type Rect = { x: number, y: number, width: number, height: number }
/** The full keyboard on the page, in pixels. On a narrow screen most of it lies outside. */
export type KeySpan = { left: number, width: number }
/** The paper hangs between the controls and the bar that reads it. */
export type RollSpace = { ceiling: number, line: number, keys: KeySpan }
export type RollPlace = RollSpace & {
  beatPixels: number
  paper: Rect
  /** Centre height and radius of the paper wound on the spool. */
  spool: { y: number, radius: number }
}

export const BEATS_IN_VIEW = 10.5
/** Bare paper beside the outer keys, in white keys. */
const MARGIN = 0.35
const SPOOL_SHARE = 0.06
const SPOOL_RADIUS = { least: 15, most: 36 }
/** The flange stands out beyond the paper, so the spool hangs a little lower. */
export const FLANGE_REACH = 1.32

export function placeRoll({ ceiling, line, keys }: RollSpace): RollPlace {
  const room = Math.max(40, line - ceiling)
  const radius = Math.min(SPOOL_RADIUS.most, Math.max(SPOOL_RADIUS.least, room * SPOOL_SHARE))
  const y = ceiling + radius * FLANGE_REACH + 2
  const key = keys.width / FULL_RANGE.whites
  return {
    ceiling, line, keys, spool: { y, radius },
    beatPixels: (line - y) / BEATS_IN_VIEW,
    paper: { x: keys.left - MARGIN * key, y: y - radius, width: keys.width + 2 * MARGIN * key, height: line - y + radius },
  }
}

export function holeWidth(midi: number): number {
  return isBlack(midi) ? 0.36 : 0.44
}

/** Height along the paper of a point seen this far above the bar. Over the spool, paper bends away from the eye. */
export function wrapPaper(above: number, { line, spool }: RollPlace): number {
  const flat = line - spool.y
  if (above <= flat) return above
  return flat + spool.radius * Math.asin(Math.min(1, (above - flat) / spool.radius))
}

/** The part of a hole on the flat paper. Its front edge meets the bar when the note sounds. */
export function holeRect(hole: Hole, beat: number, place: RollPlace): Rect | null {
  const { line, beatPixels, keys, spool } = place
  const key = keys.width / FULL_RANGE.whites
  const bottom = Math.min(line, line - (hole.start - beat) * beatPixels)
  const top = Math.max(spool.y, line - (hole.end - beat - HOLE_GAP) * beatPixels)
  if (bottom - top < 2) return null
  const width = holeWidth(hole.midi) * key
  return { x: keys.left + (keyLeft(hole.midi) + 0.5) * key - width / 2, y: top, width, height: bottom - top }
}
