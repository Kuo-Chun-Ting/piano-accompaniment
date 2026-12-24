import { DataUtils } from 'three'

/** The sheet as simulated by tools/roll/cloth.py: how far each point stands from a rigid sheet, in sheet widths. */
export type ClothPart = 'fall' | 'rise' | 'rest'
type Moving = Exclude<ClothPart, 'rest'>
type Span = { offset: number, frames: number, rows: number, columns: number }
export type ClothHeader = { fps: number, parts: Record<ClothPart, Span>, travel: Record<Moving, number[]> }
export type Cloth = ClothHeader & { values: Float32Array }

const AXES = 3
/** Places on a line of values: four neighbours and their weights. */
type Pick = { at: number[], weights: number[] }

export function readCloth(header: ClothHeader, bytes: ArrayBuffer): Cloth {
  return { ...header, values: Float32Array.from(new Uint16Array(bytes), DataUtils.fromHalfFloat) }
}

export function motionSeconds({ parts, fps }: Cloth, part: Moving): number {
  return parts[part].frames / fps
}

/** Share of the way paid out. The rest of the time the sheet only settles. */
export function travelAt({ travel, fps }: Cloth, part: Moving, seconds: number): number {
  const path = travel[part]
  const at = Math.min(path.length - 1, seconds * fps)
  const from = Math.floor(at)
  const start = path[from]!
  return start + (path[Math.min(path.length - 1, from + 1)]! - start) * (at - from)
}

/** Writes x, y and z for every crossing of `down` and `across`, both from 0 to 1. */
export function layBends(cloth: Cloth, part: ClothPart, seconds: number, across: number[], down: number[], out: Float32Array): void {
  const { rows, columns } = cloth.parts[part]
  const frame = blendFrames(cloth, part, seconds)
  const columnPicks = across.map(share => pick(share, columns))
  const wide = new Float32Array(rows * across.length * AXES)
  for (let row = 0; row < rows; row++) {
    columnPicks.forEach(({ at, weights }, column) => {
      for (let axis = 0; axis < AXES; axis++) {
        let sum = 0
        for (let i = 0; i < 4; i++) sum += frame[(row * columns + at[i]!) * AXES + axis]! * weights[i]!
        wide[(row * across.length + column) * AXES + axis] = sum
      }
    })
  }
  const stride = across.length * AXES
  down.forEach((share, row) => {
    const { at, weights } = pick(share, rows)
    for (let i = 0; i < stride; i++) {
      out[row * stride + i] = wide[at[0]! * stride + i]! * weights[0]! + wide[at[1]! * stride + i]! * weights[1]!
        + wide[at[2]! * stride + i]! * weights[2]! + wide[at[3]! * stride + i]! * weights[3]!
    }
  })
}

function blendFrames({ parts, fps, values }: Cloth, part: ClothPart, seconds: number): Float32Array {
  const { offset, frames, rows, columns } = parts[part]
  const size = rows * columns * AXES
  const at = Math.min(frames - 1, Math.max(0, seconds * fps))
  const from = Math.floor(at)
  const share = at - from
  const near = values.subarray(offset + from * size, offset + (from + 1) * size)
  if (!share) return near
  const far = values.subarray(offset + (from + 1) * size, offset + (from + 2) * size)
  return near.map((value, i) => value + (far[i]! - value) * share)
}

/** Catmull-Rom weights, so the coarse simulation reads as one smooth surface. */
function pick(share: number, count: number): Pick {
  const at = Math.min(1, Math.max(0, share)) * (count - 1)
  const from = Math.min(count - 2, Math.floor(at))
  const t = at - from
  const clamp = (index: number) => Math.min(count - 1, Math.max(0, index))
  const weights = [
    -0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3,
    0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3,
  ]
  // At the edges the outer neighbour is the edge itself.
  return { at: [clamp(from - 1), from, from + 1, clamp(from + 2)], weights }
}
