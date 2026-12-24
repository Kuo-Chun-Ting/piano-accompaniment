import type { ScoreChord, ScoreMeasure, ScorePedalInterval, ScoreVersion } from '../arrangement/types'
import type { ScoreEdits } from '../score-library/scoreDocument'

export function readChords(measure: ScoreMeasure): ScoreChord[] {
  if (measure.chords) return measure.chords
  return measure.staves.find(staff => staff.id === 'treble')!.voices.flatMap(voice =>
    voice.events.flatMap(event => event.chordSymbol ? [{ startBeat: event.startBeat, symbol: event.chordSymbol }] : []))
}

export function parseChord(value: string): string | null {
  const chord = value.trim().replaceAll('♭', 'b').replaceAll('♯', '#')
    .replace(/(^|\/)([a-g])/g, letter => letter.toUpperCase())
  const format = /^[A-G][#b]?(?:maj|min|m|M|dim|aug|°|ø|\+|-)?(?:5|6|7|9|11|13|maj7)?(?:sus[24]?|add(?:2|4|9|11|13))?(?:[#b](?:5|9|11|13))*(?:\/[A-G][#b]?)?$/
  return !chord || format.test(chord) ? chord : null
}

export function changeChord(version: ScoreVersion, at: number, symbol: string): ScoreEdits {
  const bar = Math.floor(at / 4)
  const startBeat = at % 4 + 1
  const measure = version.measures[bar]!
  const chords = readChords(measure).filter(chord => chord.startBeat !== startBeat)
  if (symbol) chords.push({ startBeat, symbol })
  chords.sort((a, b) => a.startBeat - b.startBeat)
  return { bars: { [bar]: { staves: measure.staves, chords } } }
}

export function changePedal(
  intervals: ScorePedalInterval[], index: number, next: ScorePedalInterval | null, length: number,
): ScorePedalInterval[] {
  const result = intervals.filter((_, i) => i !== index)
  if (!next) return result
  const original = intervals[index]
  const anchor = original?.startBeatOffset ?? next.startBeatOffset
  const left = result.filter(item => item.startBeatOffset < anchor).at(-1)?.endBeatOffset ?? 0
  const right = result.find(item => item.startBeatOffset >= anchor)?.startBeatOffset ?? length
  // Detected timings can fall between half beats. Snap only the edge being edited.
  const snap = (beat: number, boundary: number, previous?: number) =>
    beat === previous || beat === boundary ? beat : Math.round(beat * 2) / 2
  const startBeatOffset = Math.max(left, snap(next.startBeatOffset, left, original?.startBeatOffset))
  const endBeatOffset = Math.min(right, snap(next.endBeatOffset, right, original?.endBeatOffset))
  if (endBeatOffset <= startBeatOffset) return intervals
  return [...result, { startBeatOffset, endBeatOffset }].sort((a, b) => a.startBeatOffset - b.startBeatOffset)
}
