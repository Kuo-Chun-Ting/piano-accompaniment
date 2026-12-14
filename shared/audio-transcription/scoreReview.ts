import type { ScoreSuggestion, ScoreVersion } from '../arrangement/types'
import { namesForSignature, pitchToMidi, spellPitch } from '../arrangement/pitch'
import { noteSpans } from '../score-editing/notes'
import { buildBeatOffsetConverter, groupNotesByOnset, SCORE_CELLS_PER_BEAT } from './midiToScore'
import type { ScoreTimeline } from './scoreTimeline'
import type { TranscribedNote, TranscriptionInput } from './types'
import type { PitchEnergyFile } from './onsetCleaning'
import type { ReviewAttack } from './reviewAttack'
import { reviewPitches, scoreHarmony, type PitchReview } from './harmonyReview'
import { reviewPedals } from './pedalReview'

export function reviewTranscription(
  version: ScoreVersion,
  input: TranscriptionInput,
  timeline: ScoreTimeline,
  energy: PitchEnergyFile,
  suspects: TranscribedNote[],
): ScoreVersion {
  const toBeat = buildBeatOffsetConverter(input.bpm, timeline.scoreStartSeconds, timeline.beatSeconds)
  const attacks = scoreAttacks(input.notes, toBeat, version.measures.length)
  const harmony = scoreHarmony(version)
  const pitches = reviewPitches(version, harmony, attacks, energy)
  const suggestions = reviewNotes(version, attacks, suspects, pitches)
  for (const issue of reviewPedals(version, harmony, input.bpm)) {
    suggestions.push({ ...issue, kind: 'pedal', id: `pedal:${issue.start}:${issue.at}` })
  }

  return suggestions.length ? { ...version, suggestions: suggestions.sort((a, b) => a.at - b.at) } : version
}

function scoreAttacks(notes: TranscribedNote[], toBeat: (seconds: number) => number, bars: number): ReviewAttack[] {
  const groups = groupNotesByOnset(notes, toBeat, bars * 4 * SCORE_CELLS_PER_BEAT)
  return [...groups.values()].flat().map(note => ({
    at: note.startCell / SCORE_CELLS_PER_BEAT, midi: note.midi,
    startSeconds: note.startSeconds, endSeconds: note.endSeconds,
  }))
}

function sourceKey({ startSeconds, midi }: Pick<ReviewAttack, 'startSeconds' | 'midi'>): string {
  return `${startSeconds}:${midi}`
}

function reviewNotes(
  version: ScoreVersion, attacks: ReviewAttack[], suspects: TranscribedNote[], pitches: PitchReview[],
): ScoreSuggestion[] {
  const notes = noteSpans(version)
  const byKey = new Map(notes.map(n => [`${n.start}:${pitchToMidi(n.pitch)}`, n]))
  const weak = new Set(suspects.map(sourceKey))
  const names = namesForSignature(version.keySignature ?? 'C')
  const suggestions: ScoreSuggestion[] = []
  const pitchByKey = new Map(pitches.map(p => [`${p.at}:${p.midi}`, p]))
  const lastAttack = new Map<number, ReviewAttack>()
  for (const attack of attacks) {
    const previous = lastAttack.get(attack.midi)
    lastAttack.set(attack.midi, attack)
    const key = `${attack.at}:${attack.midi}`
    const note = byKey.get(key)
    if (!note) continue
    const target = { pitch: note.pitch, staff: note.staff, at: attack.at }
    const issue = pitchByKey.get(key)
    if (weak.has(sourceKey(attack))) {
      // Chord layout can shorten a held key to make room for another voice.
      const prior = previous && byKey.get(`${previous.at}:${attack.midi}`)
      const shortened = previous && attack.startSeconds - previous.endSeconds <= 0.02 &&
        prior?.staff === note.staff && note.start - prior.start - prior.duration === 1 / SCORE_CELLS_PER_BEAT
      suggestions.push({ ...target, kind: 'repeat', id: 'repeat:' + key,
        ...(shortened && { bridgeFrom: prior.start }) })
    } else if (issue) {
      suggestions.push({ ...target, kind: 'pitch', id: 'pitch:' + key, chord: issue.chord,
        candidates: issue.candidates.map(candidate => spellPitch(candidate, names)) })
    }
  }
  return suggestions
}
