import type { AssignedNote } from './midiToScore'

export const MAX_HAND_SPAN_SEMITONES = 16
const FINGERS_PER_HAND = 5

type Attack = { startCell: number, active: AssignedNote[] }
type Split = { changes: AssignedNote[], span: number }

export function resolveHandConflicts(notes: AssignedNote[]): void {
  const attacks = collectAttacks(notes)
  for (const [index, { active }] of attacks.entries()) {
    if (active.length > FINGERS_PER_HAND * 2 || !hasConflict(active)) continue
    const split = findPlayableSplit(attacks, index)
    if (!split) continue
    for (const note of split.changes) note.staffId = note.staffId === 'bass' ? 'treble' : 'bass'
  }
}

function collectAttacks(notes: AssignedNote[]): Attack[] {
  const attacks: Attack[] = []
  for (const note of notes) {
    const previous = attacks.at(-1)
    if (previous?.startCell === note.startCell) {
      previous.active.push(note)
      continue
    }
    const held = previous?.active.filter(active => active.endCell > note.startCell) ?? []
    attacks.push({ startCell: note.startCell, active: [...held, note] })
  }
  return attacks
}

function hasConflict(active: AssignedNote[], changes: AssignedNote[] = []): boolean {
  const left: number[] = []
  const right: number[] = []
  for (const note of active) {
    const isLeft = (note.staffId === 'bass') !== changes.includes(note)
    if (isLeft) left.push(note.midi)
    else right.push(note.midi)
  }
  if (changes.length && Math.max(left.length, right.length) > FINGERS_PER_HAND) return true
  return Math.max(...left) > Math.min(...right)
    || Math.max(...left) - Math.min(...left) > MAX_HAND_SPAN_SEMITONES
    || Math.max(...right) - Math.min(...right) > MAX_HAND_SPAN_SEMITONES
}

function findPlayableSplit(attacks: Attack[], index: number): Split | undefined {
  const { active, startCell } = attacks[index]!
  const ordered = [...active].sort((a, b) => a.midi - b.midi)
  let best: Split | undefined
  // Every non-crossing assignment splits the sorted pitches at one boundary.
  const minLeft = Math.max(0, ordered.length - FINGERS_PER_HAND)
  for (let left = minLeft; left <= Math.min(FINGERS_PER_HAND, ordered.length); left++) {
    const size = Math.max(span(ordered.slice(0, left)), span(ordered.slice(left)))
    if (size > MAX_HAND_SPAN_SEMITONES) continue
    const changes = ordered.filter((note, i) => (note.staffId === 'bass') !== (i < left))
    if (changes.some(note => note.startCell !== startCell)) continue
    if (best && (changes.length > best.changes.length
      || (changes.length === best.changes.length && size >= best.span))) continue
    if (createsLaterConflict(attacks, index, changes)) continue
    best = { changes, span: size }
  }
  return best
}

function span(ordered: AssignedNote[]): number {
  return ordered.length ? ordered.at(-1)!.midi - ordered[0]!.midi : 0
}

function createsLaterConflict(attacks: Attack[], index: number, changes: AssignedNote[]): boolean {
  const endCell = Math.max(...changes.map(note => note.endCell))
  for (let i = index + 1; i < attacks.length; i++) {
    const { startCell, active } = attacks[i]!
    if (startCell >= endCell) break
    if (hasConflict(active, changes)) return true
  }
  return false
}
