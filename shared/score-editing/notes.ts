import type { ScoreEvent, ScoreStaff, ScoreVersion } from '../arrangement/types'
import { chroma, namesForSignature, noteValue, pitchToMidi, spellPitch } from '../arrangement/pitch'
import type { ScoreEdits } from '../score-library/scoreDocument'
import { readChords } from './markings'

export type NoteSpan = {
  staff: ScoreStaff['id']
  start: number
  duration: number
  pitch: string
  finger?: number
}

export const durations = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25]
const letters = 'CDEFGAB'

export function staffStep(pitch: string): number {
  return Number(pitch.slice(-1)) * 7 + letters.indexOf(pitch[0]!)
}

export function stepPitch(pitch: string, steps: number, signature = 'C'): string {
  const position = staffStep(pitch) + steps
  const degree = (position - letters.indexOf(signature[0]!) + 7) % 7
  const name = namesForSignature(signature)[chroma(noteValue(signature) + [0, 2, 4, 5, 7, 9, 11][degree]!)]!
  return name + String(Math.floor(position / 7))
}

export function sourcePitch(display: string, offset: number, signature = 'C'): string {
  return offset ? spellPitch(pitchToMidi(display) - offset, namesForSignature(signature)) : display
}

// A single key press can have several noteheads, including on both sides of a barline.
export function noteSpans(version: ScoreVersion): NoteSpan[] {
  const result: NoteSpan[] = []
  const tied = new Map<string, NoteSpan>()
  version.measures.forEach((measure, bar) => {
    for (const staff of measure.staves) {
      for (const voice of staff.voices) {
        for (const event of voice.events) {
          const start = bar * 4 + event.startBeat - 1
          for (const note of event.notes) {
            const key = staff.id + note.pitch
            const previous = note.tieFromPrevious && tied.get(key)
            let span: NoteSpan
            if (previous && previous.start + previous.duration === start) {
              span = previous
              span.duration += event.durationBeats
            } else {
              span = { staff: staff.id, start, duration: event.durationBeats, pitch: note.pitch }
              if (note.finger) span.finger = note.finger
              result.push(span)
            }
            if (note.tieToNext) tied.set(key, span)
            else tied.delete(key)
          }
        }
      }
    }
  })
  return result.sort((a, b) => a.start - b.start || pitchToMidi(a.pitch) - pitchToMidi(b.pitch))
}

export function headPitchesAt(staves: ScoreStaff[], staffId: ScoreStaff['id'], at: number): string[] {
  const staff = staves.find(item => item.id === staffId)
  const beat = at % 4 + 1
  return staff?.voices.flatMap(voice =>
    voice.events.find(event => event.startBeat === beat)?.notes.map(note => note.pitch) ?? []
  ) ?? []
}

export function sameNote(a: NoteSpan, b: NoteSpan | null): boolean {
  return !!b && a.start === b.start && a.pitch === b.pitch && a.staff === b.staff
}

export function canPlace(notes: NoteSpan[], length: number, previous: NoteSpan | null, next: NoteSpan): boolean {
  const midi = pitchToMidi(next.pitch)
  const end = next.start + next.duration
  if (!(midi >= 21 && midi <= 108) || next.start < 0 || next.duration <= 0 || end > length) return false
  return !notes.some(note => {
    if (sameNote(note, previous) || note.staff !== next.staff || note.start >= end ||
      note.start + note.duration <= next.start) return false
    if (pitchToMidi(note.pitch) === midi) return true
    return note.start > next.start && (!previous || next.duration > previous.duration)
  })
}

export function editNote(version: ScoreVersion, previous: NoteSpan | null, next: NoteSpan | null): ScoreEdits {
  const notes = noteSpans(version).filter(note => !sameNote(note, previous))
  if (next) notes.push(next)
  const bars: NonNullable<ScoreEdits['bars']> = {}
  const affected = [previous, next].filter((note): note is NoteSpan => note !== null)
  for (const note of affected) {
    for (let bar = Math.floor(note.start / 4); bar * 4 < note.start + note.duration; bar++) {
      if (bars[bar]) continue
      const measure = version.measures[bar]!
      const staves = measure.staves.map(staff => {
        if (!affected.some(item => item.staff === staff.id)) return staff
        const active = notes.filter(n => n.staff === staff.id && n.start < bar * 4 + 4 && n.start + n.duration > bar * 4)
        return { ...staff, voices: [{ id: staff.voices[0]!.id, events: writeEvents(active, bar * 4) }] }
      })
      bars[bar] = { staves, chords: readChords(measure) }
    }
  }
  const edits: ScoreEdits = { bars }
  if (next && next.start < (version.playbackStartBeat ?? 0)) edits.playbackStartBeat = next.start
  return edits
}

function writeEvents(notes: NoteSpan[], from: number): ScoreEvent[] {
  const events: ScoreEvent[] = []
  const boundaries = notes.flatMap(n => [n.start, n.start + n.duration])
  for (let beat = from; beat < from + 4;) {
    const until = Math.min(from + 4, ...boundaries.filter(b => b > beat))
    const durationBeats = durations.find(d => d <= until - beat)!
    const active = notes.filter(n => n.start <= beat && beat < n.start + n.duration)
      .sort((a, b) => pitchToMidi(a.pitch) - pitchToMidi(b.pitch))
    events.push({
      startBeat: beat - from + 1, durationBeats,
      notes: active.map(n => ({
        pitch: n.pitch,
        ...(n.finger && n.start === beat && { finger: n.finger }),
        ...(beat > n.start && { tieFromPrevious: true }),
        ...(beat + durationBeats < n.start + n.duration && { tieToNext: true }),
      })),
    })
    beat += durationBeats
  }
  return events
}
