export type ScoreKeySignature =
  | 'C' | 'G' | 'D' | 'A' | 'E' | 'B' | 'F#' | 'C#'
  | 'F' | 'Bb' | 'Eb' | 'Ab' | 'Db' | 'Gb' | 'Cb'

export type ScoreEvent = {
  startBeat: number
  durationBeats: number
  notes: ScoreNote[]
  isSpacer?: true
  chordSymbol?: string
}

export type ScoreNote = {
  pitch: string
  finger?: number
  tieFromPrevious?: boolean
  tieToNext?: boolean
}

export type ScoreVoice = {
  id: string
  events: ScoreEvent[]
}

export type ScoreStaff = {
  id: 'treble' | 'bass'
  clef: 'treble' | 'bass'
  voices: ScoreVoice[]
}

export type ScoreLyricCue = {
  startBeat: number
  text: string
  /** Original separator when this cue and the preceding lyric were split. */
  joinPrevious?: string
  /** A linked syllable restores this spelling when merged with its left neighbor. */
  wordLink?: '' | '-'
}

export type ScoreChord = { startBeat: number; symbol: string }

export type ScoreMeasure = {
  chords?: ScoreChord[]
  index: number
  lyrics: ScoreLyricCue[]
  staves: ScoreStaff[]
}

export type ScorePedalInterval = {
  startBeatOffset: number
  endBeatOffset: number
}

type ReviewLocation = { id: string; at: number }
type ReviewNote = ReviewLocation & { pitch: string; staff: ScoreStaff['id'] }
export type ScoreSuggestion =
  | (ReviewNote & { kind: 'repeat'; bridgeFrom?: number })
  | (ReviewNote & { kind: 'pitch'; chord: string; candidates: string[] })
  | (ReviewLocation & { kind: 'pedal'; start: number; end: number; chord: string })

export type ScoreVersion = {
  suggestions?: ScoreSuggestion[]
  playbackStartBeat?: number
  measures: ScoreMeasure[]
  keySignature?: ScoreKeySignature
  pedalIntervals?: ScorePedalInterval[]
}
