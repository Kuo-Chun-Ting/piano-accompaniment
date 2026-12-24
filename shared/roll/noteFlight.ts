import type { Rect } from './rollGeometry'
import type { Hole } from './rollNotes'

export type Flight = { hole: Hole, head: Rect, order: number }

const TILT = -0.35
const INK = [26, 20, 16] as const
/** At night the notes travel as light. By day they are dark on bright paper from the start. */
const NIGHT = { treble: [255, 219, 163], bass: [255, 176, 189], glow: 0.95 } as const
const DAY = { treble: [110, 57, 15], bass: [85, 27, 51], glow: 0 } as const

export function smooth(value: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * One timeline for both directions, from the roll (0) to the score (1).
 * The notes land first. Then the reading light comes on and they turn into ink.
 */
export function readTurn(progress: number) {
  return {
    roll: 1 - smooth(progress, 0.02, 0.34),
    staves: smooth(progress, 0, 0.2),
    light: smooth(progress, 0.74, 1),
    ink: smooth(progress, 0.78, 0.96),
    flight: (order: number) => smooth(progress, 0.04 + order * 0.32, 0.4 + order * 0.32),
    sparks: 1 - smooth(progress, 0.86, 1),
  }
}

export function drawFlights(
  context: CanvasRenderingContext2D,
  flights: Flight[],
  progress: number,
  day: boolean,
  holeRect: (hole: Hole) => Rect | null,
): void {
  const { width, height } = context.canvas
  const ratio = Math.min(devicePixelRatio, 2)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, width, height)
  const turn = readTurn(progress)
  if (progress <= 0 || turn.sparks <= 0) return
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.globalAlpha = turn.sparks
  for (const { hole, head, order } of flights) {
    const from = holeRect(hole)
    if (from) drawSpark(context, day ? DAY : NIGHT, hole, from, head, turn.flight(order), turn.light)
  }
  context.globalAlpha = 1
}

function drawSpark(
  context: CanvasRenderingContext2D, look: typeof NIGHT | typeof DAY, hole: Hole, from: Rect, head: Rect, t: number, light: number,
): void {
  const mix = (a: number, b: number): number => a + (b - a) * t
  // Shorten early, so long chords separate before they cross each other.
  const shape = smooth(t, 0, 0.62)
  const width = from.width + (head.width - from.width) * shape
  const length = from.height + (head.height - from.height) * shape
  // Travel from the start of the note, the end nearest the keys.
  const x = mix(from.x + from.width / 2, head.x + head.width / 2)
  const start = from.y + from.height
  const y = mix(start - from.width / 2, head.y + head.height / 2) - (length - width) / 2 * (1 - shape)
  const color = look[hole.staff].map((value, i) => Math.round(value + (INK[i]! - value) * light))
  context.save()
  context.translate(x, y - (1 - shape) * (length - width) / 2)
  context.rotate(TILT * shape)
  context.fillStyle = `rgb(${color.join()})`
  context.shadowColor = `rgba(255, 176, 90, ${look.glow * (1 - light)})`
  context.shadowBlur = 26
  context.beginPath()
  context.roundRect(-width / 2, -length / 2, width, length, Math.min(width, length) / 2)
  context.fill()
  context.restore()
}
