import type { PlaybackStatus } from '../audio/playbackStatus'
import type { ScoreVersion } from '../arrangement/types'
import type { PerformanceState } from '../audio/performanceState'
import type { PlaybackPosition } from '../audio/playbackSchedule'
import type { KeyWindow } from './keyboard'
import type { Hole } from './rollNotes'

/** The one player of the open song. The score, the roll and the room all read and drive it. */
export type RollPlayer = {
  /** Includes the draft and the transposition. */
  version: ScoreVersion
  /** The key presses of this version. */
  holes: Hole[]
  title: string
  /** The only beat there is. Everything on the page is shown at it. */
  position: PlaybackPosition
  /** The notes, keys and pedal at this position. Undefined until the song is played, and again once it stops. */
  performance: PerformanceState | undefined
  durationSeconds: number
  status: PlaybackStatus
  mode: 'score' | 'reference'
  bpm: number
  sourceBpm: number
  error: string
  editing: boolean
  /** The scrolling area that holds the staves and the playback controls. */
  stage: HTMLElement | null
  /** The keyboard at the foot of the page. The staves and the roll share it. */
  instrument: HTMLElement | null
  /** The part of the keyboard in view on a narrow screen. */
  keys: KeyWindow | undefined
  playPause: (opening?: Promise<boolean>) => Promise<void>
  pause: () => void
  stop: () => void
  /** Starts sounding from here. Progress runs from 0 to 1. */
  play: (progress: number) => Promise<void>
  /** Moves without changing whether it plays. */
  locate: (progress: number) => Promise<void>
  /** Follows paper that a hand is moving. Pause first, or the sound starts again at every movement. */
  scroll: (progress: number) => void
  /** Also holds down the keys that fast paper has only just passed. */
  showPassed: (holes: Hole[]) => void
  seekMeasure: (index: number) => Promise<void>
  setTempo: (bpm: number) => void
  setMode: (mode: 'score' | 'reference') => Promise<void>
  preview: (pitch: string) => Promise<void>
  beginEdit: () => void
}
