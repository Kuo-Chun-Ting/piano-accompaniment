import { FULL_RANGE, keyLeft, type KeyWindow } from './keyboard'
import { isBlack } from './rollNotes'

// The keyboard is drawn from pictures made by tools/roll/keys.py. These are its measurements in white keys.
const PITCH_CM = 2.35
const EYE = 220 / PITCH_CM
const LOWEST = -1.72 / PITCH_CM
const HIGHEST = 11.55 / PITCH_CM
const VIEW_ANGLE = 43 * Math.PI / 180
const BLACK_FRONT = 5.4 / PITCH_CM * Math.sin(VIEW_ANGLE)

/** Height of the whole picture. */
export const KEY_PICTURE_HEIGHT = HIGHEST - LOWEST
/** Each lacquered block beside the keys. */
export const CHEEK_WIDTH = 8 / PITCH_CM
/** How far down the black keys come, as a share of the height. */
export const BLACK_REACH = (HIGHEST - BLACK_FRONT) / KEY_PICTURE_HEIGHT

const BLACK_KEY = 0.5
/** A slice is wider than its key, because the fronts lean and the black keys stand tall. */
const WHITE_SLICE = 1.6
const BLACK_SLICE = 0.92

export type KeyStyle = { left: string, width: string, '--zoom': string, '--at': string, '--side': string, '--shape': string }

/** The place of one key on the keyboard, and of its slice in the pictures. */
export function keyStyle(midi: number): KeyStyle {
  const black = isBlack(midi)
  const key = black ? BLACK_KEY : 1
  const slice = black ? BLACK_SLICE : WHITE_SLICE
  const left = keyLeft(midi, slice)
  return {
    left: percent(keyLeft(midi, key) / FULL_RANGE.whites), width: percent(key / FULL_RANGE.whites),
    '--zoom': percent(FULL_RANGE.whites / slice),
    '--at': percent(left / (FULL_RANGE.whites - slice)),
    '--side': percent((key - slice) / 2 / key),
    '--shape': black ? 'none' : `polygon(${outline(left, slice)})`,
  }
}

/** The top is a straight strip. Below its front edge the key leans towards the player's place at the middle. */
function outline(left: number, width: number): string {
  const depth = LOWEST / Math.cos(VIEW_ANGLE)
  const from = (width - 1) / 2
  const to = (width + 1) / 2
  const front = HIGHEST / KEY_PICTURE_HEIGHT
  const lean = (edge: number) => edge + depth * (left + edge - FULL_RANGE.whites / 2) / EYE
  return [[from, 0], [to, 0], [to, front], [lean(to), 1], [lean(from), 1], [from, front]]
    .map(([x, y]) => percent(x! / width) + ' ' + percent(y!)).join(', ')
}

/** On a narrow screen the keyboard is wider than the page and slides to the notes in use. */
export function trackStyle(view: KeyWindow | undefined): { width: string, transform: string } | undefined {
  return view && {
    width: percent(FULL_RANGE.whites / view.whites),
    transform: `translateX(${-view.start / FULL_RANGE.whites * 100}%)`,
  }
}

function percent(share: number): string {
  return share * 100 + '%'
}
