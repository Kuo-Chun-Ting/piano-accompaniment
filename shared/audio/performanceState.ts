import type { ScoreVersion } from '../arrangement/types'
import { BEAT_EPSILON, pressedAt, soundingAt } from '../roll/keyboard'
import { readHoles, type Hole } from '../roll/rollNotes'
import { measureAt } from '../arrangement/scoreTimeline'

/** What is played at one beat. The staves, the roll, the keys and the room all show this, whatever is heard. */
export type PerformanceState = {
  beat: number
  measureIndex: number
  /** Notes held by the written score. */
  sounding: Hole[]
  /** Keys that are down. A repeated key comes up shortly before it is struck again. */
  pressed: Hole[]
  pedal: boolean
}

/** `passed` adds the keys that paper moved by hand has just left behind. */
export function createPerformance(version: ScoreVersion, holes: Hole[] = readHoles(version)): (beat: number, passed?: Hole[]) => PerformanceState {
  const pedals = version.pedalIntervals ?? []
  return (beat, passed) => {
    const at = beat + BEAT_EPSILON
    return {
      beat, measureIndex: measureAt(beat, version.measures.length),
      sounding: soundingAt(holes, beat), pressed: pressedAt(holes, beat, passed),
      pedal: pedals.some(({ startBeatOffset, endBeatOffset }) => startBeatOffset <= at && at < endBeatOffset),
    }
  }
}
