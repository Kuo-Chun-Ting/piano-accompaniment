import { getScoreCueX, type ScoreBeatPosition } from '../ui/scoreLayout'
import type { ScoreStaff } from '../arrangement/types'

export type NoteHead = { staff: ScoreStaff['id']; at: number; pitch: string; x: number; y: number }
export type BarLayout = {
  index: number
  left: number
  positions: ScoreBeatPosition[]
  heads: NoteHead[]
  treble: number
  bass: number
  step: number
}

export function nearestBeat(bars: BarLayout[], x: number, division: number, includeEnd = false): number {
  const bar = bars.find(b => x < b.positions.at(-1)!.x) ?? bars.at(-1)!
  let closest = 0
  let distance = Infinity
  for (let i = 0; i < 4 * division + Number(includeEnd); i++) {
    const delta = Math.abs(x - getScoreCueX(1 + i / division, bar.positions))
    if (delta < distance) {
      closest = i / division
      distance = delta
    }
  }
  return bar.index * 4 + closest
}
