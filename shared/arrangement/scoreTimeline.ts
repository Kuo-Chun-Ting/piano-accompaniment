import type { ScoreEvent, ScoreNote, ScoreStaff, ScoreVersion } from './types'

export const BEATS_PER_MEASURE = 4
export const BEAT_EPSILON = 1e-6

export function measureAt(beat: number, count: number): number {
  const bar = Math.floor((beat + BEAT_EPSILON) / BEATS_PER_MEASURE)
  return Math.max(0, Math.min(count - 1, bar))
}

type Entry = {
  start: number
  measureIndex: number
  staffId: ScoreStaff['id']
  voiceId: string
  eventIndex: number
  event: ScoreEvent
}

export type Attack = Entry & { duration: number, note?: ScoreNote }

function chronologicalEvents(version: ScoreVersion): Entry[] {
  const entries: Entry[] = []
  version.measures.forEach(({ staves }, measureIndex) => {
    for (const staff of staves) {
      for (const voice of staff.voices) {
        voice.events.forEach((event, eventIndex) => {
          const start = measureIndex * BEATS_PER_MEASURE + event.startBeat - 1
          entries.push({ start, measureIndex, staffId: staff.id, voiceId: voice.id, eventIndex, event })
        })
      }
    }
  })
  return entries.sort((a, b) => a.start - b.start)
}

/** Ties can cross voices. A rest between two marked heads still requires a fresh attack. */
export function readTimeline(version: ScoreVersion): Attack[] {
  const timeline: Attack[] = []
  const ties = new Map<string, Attack>()
  for (const entry of chronologicalEvents(version)) {
    const { durationBeats: duration, notes } = entry.event
    if (!notes.length) timeline.push({ ...entry, duration })
    for (const note of notes) {
      const key = entry.staffId + note.pitch
      const previous = note.tieFromPrevious && ties.get(key)
      let attack: Attack
      if (previous && Math.abs(previous.start + previous.duration - entry.start) < BEAT_EPSILON) {
        attack = previous
        attack.duration += duration
      } else {
        attack = { ...entry, duration, note }
        timeline.push(attack)
      }
      if (note.tieToNext) ties.set(key, attack)
      else ties.delete(key)
    }
  }
  return timeline
}
