import type { ScorePedalInterval, ScoreVersion } from '../arrangement/types'
import { BEATS_PER_MEASURE, measureAt, readTimeline, type Attack } from '../arrangement/scoreTimeline'
export { BEATS_PER_MEASURE } from '../arrangement/scoreTimeline'

export type PlaybackEvent = {
  id: string
  measureIndex: number
  staffId: 'treble' | 'bass'
  voiceId: string
  eventIndex: number
  startBeat: number
  durationBeats: number
  startSeconds: number
  durationSeconds: number
  pitches: string[]
  velocity?: number
}

export type PlaybackSchedule = {
  events: PlaybackEvent[]
  totalDurationSeconds: number
  secondsPerBeat: number
  measureCount: number
}

export type PlaybackPosition = {
  elapsedSeconds: number
  totalDurationSeconds: number
  progress: number
  measureIndex: number
  measureProgress: number
  beat: number
  activeEventIds: string[]
}

export function buildPlaybackSchedule(version: ScoreVersion, bpm: number, timeline: Attack[] = readTimeline(version)): PlaybackSchedule {
  const secondsPerBeat = 60 / bpm
  const events = timeline.map(({ start, event, measureIndex, staffId, voiceId, eventIndex, duration, note }) => ({
    id: `measure-${measureIndex}-${staffId}-${voiceId}-${eventIndex}`,
    measureIndex, staffId, voiceId, eventIndex, startBeat: event.startBeat, durationBeats: duration,
    startSeconds: start * secondsPerBeat, durationSeconds: duration * secondsPerBeat,
    pitches: note ? [note.pitch] : [],
  }))
  applyPedalSustain(events, version.pedalIntervals ?? [], secondsPerBeat)

  return {
    events,
    totalDurationSeconds: version.measures.length * BEATS_PER_MEASURE * secondsPerBeat,
    secondsPerBeat,
    measureCount: version.measures.length,
  }
}

function applyPedalSustain(
  events: PlaybackEvent[],
  intervals: ScorePedalInterval[],
  secondsPerBeat: number,
): void {
  for (const event of events) {
    if (event.pitches.length === 0) {
      continue
    }

    const startBeatOffset = event.measureIndex * BEATS_PER_MEASURE + event.startBeat - 1
    const endBeatOffset = startBeatOffset + event.durationBeats
    const pedal = intervals.find(interval =>
      interval.startBeatOffset <= endBeatOffset && endBeatOffset < interval.endBeatOffset)
    if (!pedal) {
      continue
    }

    event.durationBeats = pedal.endBeatOffset - startBeatOffset
    event.durationSeconds = event.durationBeats * secondsPerBeat
  }
}

export function buildPlaybackPosition(
  schedule: PlaybackSchedule,
  elapsedSeconds: number,
): PlaybackPosition {
  const elapsed = Math.min(Math.max(elapsedSeconds, 0), schedule.totalDurationSeconds)
  const offset = elapsed / schedule.secondsPerBeat
  const measureIndex = measureAt(offset, schedule.measureCount)
  const within = Math.max(0, offset - measureIndex * BEATS_PER_MEASURE)
  const measureProgress = within / BEATS_PER_MEASURE
  const beat = measureProgress >= 1 ? BEATS_PER_MEASURE : within + 1

  return {
    elapsedSeconds: elapsed,
    totalDurationSeconds: schedule.totalDurationSeconds,
    progress: schedule.totalDurationSeconds === 0 ? 0 : elapsed / schedule.totalDurationSeconds,
    measureIndex,
    measureProgress,
    beat,
    activeEventIds: schedule.events
      .filter((event) => event.startSeconds <= elapsed && elapsed < event.startSeconds + event.durationSeconds)
      .map((event) => event.id),
  }
}

export function getMeasureSeekSeconds(measureIndex: number, measureProgress: number, bpm: number): number {
  const clampedProgress = Math.min(Math.max(measureProgress, 0), 1)
  return (measureIndex * BEATS_PER_MEASURE + clampedProgress * BEATS_PER_MEASURE) * (60 / bpm)
}

export function retimePlaybackSeconds(
  elapsedSeconds: number,
  fromSecondsPerBeat: number,
  toBpm: number,
): number {
  const absoluteBeatOffset = elapsedSeconds / fromSecondsPerBeat
  return absoluteBeatOffset * (60 / toBpm)
}
