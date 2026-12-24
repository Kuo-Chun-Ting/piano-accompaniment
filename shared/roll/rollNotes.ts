import { BEAT_EPSILON, type Attack } from '../arrangement/scoreTimeline'
import { pitchToMidi } from '../arrangement/pitch'
import { normalizeLyrics } from '../arrangement/lyrics'
import type { ScoreStaff, ScoreVersion } from '../arrangement/types'
import { noteSpans } from '../score-editing/notes'

export type Hole = { id: string, midi: number, staff: ScoreStaff['id'], start: number, end: number }
export type KeyRange = { low: number, high: number, whites: number }
export type Phrase = { start: number, words: { at: number, text: string }[] }
/** One notehead in the order the staff component draws it. `hole` is the key press it belongs to. */
export type Head = { hole: string, at: number }

const OCTAVE = 12
/** How far each black key stands from the gap between its white neighbours. The models use the same numbers. */
const BLACK_SHIFT: Record<number, number> = { 1: -0.09, 3: 0.09, 6: -0.13, 8: 0, 10: 0.13 }
const PHRASE_GAP = 1.5
const PHRASE_LENGTH = 9

export function isBlack(midi: number): boolean {
  return midi % OCTAVE in BLACK_SHIFT
}

export function readHoles(version: ScoreVersion, timeline?: Attack[]): Hole[] {
  return noteSpans(version, timeline).map(note => ({
    id: holeId(note.staff, note.pitch, note.start),
    midi: pitchToMidi(note.pitch), staff: note.staff, start: note.start, end: note.start + note.duration,
  }))
}

/** Key centre in white-key widths, with the middle of the keyboard at 0. */
export function keyX(midi: number, range: KeyRange): number {
  let whites = 0
  for (let key = range.low; key < midi; key++) if (!isBlack(key)) whites++
  return whites + (BLACK_SHIFT[midi % OCTAVE] ?? 0.5) - range.whites / 2
}

/** Rests are drawn with the same element as notes. Music fonts keep noteheads in one range of characters. */
export function isNotehead(glyph: string): boolean {
  const code = glyph.codePointAt(0) ?? 0
  return code >= 0xe0a0 && code <= 0xe0ff
}

export function readHeads(version: ScoreVersion, holes: Hole[], bar: number): Head[] {
  const staves = version.measures[bar]?.staves ?? []
  return (['treble', 'bass'] as const).flatMap(id =>
    staves.filter(staff => staff.id === id).flatMap(staff => staff.voices.flatMap(voice => voice.events.flatMap(event => {
      const at = bar * 4 + event.startBeat - 1
      return event.notes.map(note => {
        const midi = pitchToMidi(note.pitch)
        const hole = holes.find(item => item.staff === id && item.midi === midi && item.start <= at && at < item.end)
        return { hole: hole?.id ?? '', at }
      })
    }))))
}

export function readPhrases(version: ScoreVersion): Phrase[] {
  const cues = normalizeLyrics(version.measures.map(measure => measure.lyrics))
    .flatMap((bar, index) => bar.map(cue => ({ at: index * 4 + cue.startBeat - 1, text: cue.text })))
  const phrases: Phrase[] = []
  for (const cue of cues) {
    const words = phrases.at(-1)?.words
    const continues = words && words.length < PHRASE_LENGTH && cue.at - words.at(-1)!.at <= PHRASE_GAP
      && !/^[A-Z]/.test(cue.text)
    if (continues) words.push(cue)
    else phrases.push({ start: cue.at, words: [cue] })
  }
  return phrases
}

/** Presses the bar passes while the paper moves, in either direction. */
export function crossedHoles(holes: Hole[], from: number, to: number): Hole[] {
  const low = Math.min(from, to) + BEAT_EPSILON
  const high = Math.max(from, to) + BEAT_EPSILON
  return holes.filter(hole => hole.start > low && hole.start <= high)
}

function holeId(staff: string, pitch: string, start: number): string {
  return staff + ':' + pitch + ':' + start
}
