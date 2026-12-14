import { pitchToMidi } from '../arrangement/pitch'
import type { ScoreSuggestion, ScoreVersion } from '../arrangement/types'
import { applyNotation, type ScoreEdits } from '../score-library/scoreDocument'
import { readChords } from './markings'
import { editNote, noteSpans, sameNote, type NoteSpan } from './notes'

export function matchingNote(notes: NoteSpan[], suggestion: Exclude<ScoreSuggestion, { kind: 'pedal' }>): NoteSpan | undefined {
  return notes.find(n => n.start === suggestion.at && n.staff === suggestion.staff && n.pitch === suggestion.pitch)
}

export function previousPress(notes: NoteSpan[], current: NoteSpan, bridgeFrom?: number): NoteSpan | undefined {
  const previous = notes.findLast(n => n.start < current.start && pitchToMidi(n.pitch) === pitchToMidi(current.pitch))
  if (!previous || previous.staff !== current.staff || previous.pitch !== current.pitch) return
  const gap = current.start - previous.start - previous.duration
  if (gap === 0 || (gap === 0.25 && previous.start === bridgeFrom)) return previous
}

export function mergeRepeat(version: ScoreVersion, current: NoteSpan): ScoreEdits | undefined {
  const issue = version.suggestions?.find(s => s.kind === 'repeat' && s.staff === current.staff &&
    s.pitch === current.pitch && s.at === current.start)
  const previous = previousPress(noteSpans(version), current, issue?.kind === 'repeat' ? issue.bridgeFrom : undefined)
  if (!previous) return
  const withoutRepeat = applyNotation(version, editNote(version, current, null))
  return editNote(withoutRepeat, previous, { ...previous, duration: current.start + current.duration - previous.start })
}

// A decision and the notation it changed belong in one undo entry, including manual edits.
export function resolveEdits(version: ScoreVersion, edits: ScoreEdits): ScoreEdits {
  if (!version.suggestions?.length || (!edits.bars && !edits.pedalIntervals && !edits.keySignature)) return edits
  const result = applyNotation(version, edits)
  const before = noteSpans(version)
  const after = noteSpans(result)
  const resolved = version.suggestions.filter(issue => {
    if (issue.kind !== 'repeat' && edits.bars && chordAt(version, issue.at) !== chordAt(result, issue.at)) return true
    if (issue.kind === 'pedal') {
      return !result.pedalIntervals?.some(p => issue.start === p.startBeatOffset && issue.end === p.endBeatOffset)
    }
    if (issue.kind === 'pitch' && version.keySignature !== result.keySignature) return true
    const previous = matchingNote(before, issue)
    const current = matchingNote(after, issue)
    return !previous || !current || previous.duration !== current.duration || previous.finger !== current.finger
  })
  if (!resolved.length) return edits
  return { ...edits, reviewed: [...(edits.reviewed ?? []), ...resolved.map(s => s.id)] }
}

function chordAt(version: ScoreVersion, at: number): string | undefined {
  for (let bar = Math.floor(at / 4); bar >= 0; bar--) {
    const chord = readChords(version.measures[bar]!).findLast(c => bar * 4 + c.startBeat - 1 <= at)
    if (chord) return chord.symbol
  }
}

export function availablePitches(notes: NoteSpan[], note: NoteSpan, candidates: string[]): string[] {
  return candidates.filter(pitch => {
    const midi = pitchToMidi(pitch)
    return midi >= 21 && midi <= 108 && !notes.some(other => !sameNote(other, note)
      && other.start < note.start + note.duration && other.start + other.duration > note.start
      && pitchToMidi(other.pitch) === midi)
  })
}
