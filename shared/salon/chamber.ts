import type { Object3D } from 'three'
import type { Point } from './navigation'
import type { NoteSpan } from '../score-editing/notes'

// Distances above a key in beats. Truncate the tail at the four-beat horizon.
export function lightSegment(note: Pick<NoteSpan,'start'|'duration'>, beat: number) {
  const head = Math.max(0,note.start-beat)
  const tail = Math.min(4,note.start+note.duration-beat)
  return tail > head ? [head,tail] as const : null
}

export function browseBooks(slots: number[], direction: number): number[] {
  const step = Math.sign(direction)
  return slots.slice(step).concat(slots.slice(0, step))
}

export function bookGesture(dx: number, dy: number, overStand: boolean): 'choose'|'cancel'|'next'|'previous' {
  if (Math.hypot(dx, dy) < 7 || overStand) return 'choose'
  if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 1.4) return dx < 0 ? 'next' : 'previous'
  return 'cancel'
}

/** A tap has an action on these objects but a drag belongs to the camera. */
export function tapOnly(target: string): boolean {
  return ['approach', 'shelf', 'Rocker', 'tree', 'Pencil', 'band', 'ribbon', 'Pendulum'].includes(target)
}

// A single anchor keeps the near and far folds of the window in the same state.
const windowCentre = { x: 2, z: -3.2 }
const reach = 3.4 // metres, includes the stowed books from the initial seat
export function withinReach(target: string, camera: Point, surface: Point): boolean {
  if (['orbit', 'shelf', 'Floor', 'Carpet', 'Fringe'].includes(target)) return true
  const at = target === 'Sash' || target.startsWith('Drape') ? windowCentre : surface
  return Math.hypot(camera.x - at.x, camera.z - at.z) <= reach
}

export function startsTurn(target: string, orbit: boolean, dx: number, dy: number): boolean {
  if (Math.hypot(dx, dy) < 7) return false
  if (target === 'curtain' || target === 'window') return orbit || Math.abs(dy) > Math.abs(dx)
  return tapOnly(target) || (orbit && ['Lid', 'Prop', 'next', 'back'].includes(target))
}

// Heavy fabric has wider pleats. Share the visible inner fold between
// highlighting, mouse picking and the padded touch target.
export function curtainHem(index: number, u: number) {
  return (index % 2 ? u : 1 - u) <= (index < 2 ? .14 : .09)
}

export function windowPart(name: string, u: number, material: string, near: boolean) {
  const latch = name === 'Sash' && (material === 'Brushed' || material === 'Patina')
  const hem = name.startsWith('Drape') && curtainHem(Number(name.at(-1)), u)
  if (!latch && !hem) return 'orbit'
  if (!near) return 'approach'
  return latch ? 'window' : 'curtain'
}

export function twoFingerGesture(dx: number, dy: number, spanChange: number) {
  const travel = Math.hypot(dx, dy)
  const spread = Math.abs(spanChange) / 2
  // Wait for the other pointer if a single update could mean either gesture.
  if (Math.max(travel, spread) < 5 || Math.abs(travel - spread) < 2) return
  return travel > spread ? 'turn' : 'zoom'
}

// Hidden objects let the ray through. Visible surfaces block controls behind them.
export function roomTarget(hit: Object3D): string | null {
  let target = ''
  for (let node: Object3D | null = hit; node; node = node.parent) {
    if (!node.visible) return null
    if (!target && /^(book\d|key\d+|next|back|Sash|Drape\d|Knob|Pull|Pendulum|Weight|Pencil|Floor|Carpet|Fringe|Bookmark\d|tree|leaf\d+|Rocker|Lid|Prop|shelf|ribbon)$/.test(node.name)) {
      target = node.name
    }
  }
  return target || 'orbit'
}
