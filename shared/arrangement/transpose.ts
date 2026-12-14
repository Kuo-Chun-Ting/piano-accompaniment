import { detectKey } from '../audio-transcription/detectKey'
import { chroma, namesForSignature, noteValue, pitchToMidi, spellPitch } from './pitch'
import type { ScoreKeySignature, ScoreSuggestion, ScoreVersion } from './types'

const preferredSignatures: ScoreKeySignature[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
type Mode = 'major' | 'minor'
type Key = { tonic: number, mode: Mode, signature: ScoreKeySignature }
export type ScoreTonality = { key: Key | null, estimated: boolean, minOffset: number, maxOffset: number }

export function signatureAt(value: number, source?: ScoreKeySignature): ScoreKeySignature {
  const pc = chroma(value)
  if (source && chroma(noteValue(source)) === pc) return source
  if (pc === 6 && source && (source.includes('b') || source === 'F')) return 'Gb'
  return preferredSignatures[pc]!
}

export function analyzeScore(version: ScoreVersion, corrected?: ScoreKeySignature): ScoreTonality {
  const notes = []
  let minOffset = -12
  let maxOffset = 12
  for (const measure of version.measures) {
    for (const staff of measure.staves) {
      for (const voice of staff.voices) {
        for (const event of voice.events) {
          for (const { pitch } of event.notes) {
            const midi = pitchToMidi(pitch)
            if (!Number.isFinite(midi)) continue
            // Key detection weights relative durations, so beats work as well as seconds.
            notes.push({ midi, startSeconds: 0, endSeconds: event.durationBeats })
            minOffset = Math.max(minOffset, 21 - midi)
            maxOffset = Math.min(maxOffset, 108 - midi)
          }
        }
      }
    }
  }
  const match = detectKey(notes)
  const mode = match?.best.mode ?? 'major'
  const key = corrected ? {
    signature: corrected, mode, tonic: chroma(noteValue(corrected) + (mode === 'minor' ? 9 : 0)),
  } : match && {
    tonic: match.best.tonic, mode: match.best.mode,
    signature: signatureAt(match.best.tonic + (match.best.mode === 'minor' ? 3 : 0), version.keySignature),
  }
  return {
    key,
    estimated: !corrected && !!match && (new Set(notes.map(n => chroma(n.midi))).size < 5 ||
      match.best.score - match.runnerUp.score < 0.1 || (!!version.keySignature && key?.signature !== version.keySignature)),
    minOffset: Math.min(0, minOffset),
    maxOffset: Math.max(0, maxOffset),
  }
}

export function targetKey(source: Key, tonic: number): Key {
  return { tonic, mode: source.mode, signature: signatureAt(tonic + (source.mode === 'minor' ? 3 : 0), source.signature) }
}

export function keyName(key: Key): string {
  const name = namesForSignature(key.signature)[key.tonic]!
  return name.replace('#', '♯').replace('b', '♭') + ' ' + key.mode
}

export function offsetForKey(source: ScoreTonality, tonic: number): number | undefined {
  if (!source.key) return undefined
  const up = chroma(tonic - source.key.tonic)
  return [up, up - 12].filter(n => n >= source.minOffset && n <= source.maxOffset)
    .sort((a, b) => Math.abs(a) - Math.abs(b))[0]
}

export function transposeVersion(version: ScoreVersion, offset: number, source: ScoreTonality): ScoreVersion {
  if (offset === 0) return version
  const signature = source.key?.signature ?? version.keySignature ?? 'C'
  const keySignature = signatureAt(noteValue(signature) + offset, signature)
  const names = namesForSignature(keySignature)
  const shiftChord = (chord: string) => transposeChord(chord, offset, keySignature)
  const shiftPitch = (pitch: string) => spellPitch(pitchToMidi(pitch) + offset, names)
  const shiftSuggestion = (issue: ScoreSuggestion): ScoreSuggestion => {
    if (issue.kind === 'pedal') return { ...issue, chord: shiftChord(issue.chord) }
    if (issue.kind === 'repeat') return { ...issue, pitch: shiftPitch(issue.pitch) }
    return { ...issue, pitch: shiftPitch(issue.pitch), chord: shiftChord(issue.chord), candidates: issue.candidates.map(shiftPitch) }
  }
  return {
    ...version, keySignature,
    ...(version.suggestions && { suggestions: version.suggestions.map(shiftSuggestion) }),
    measures: version.measures.map(measure => ({
      ...measure,
      ...(measure.chords && { chords: measure.chords.map(c => ({ ...c, symbol: shiftChord(c.symbol) })) }),
      chordSymbols: measure.chordSymbols.map(shiftChord),
      staves: measure.staves.map(staff => ({
        ...staff, voices: staff.voices.map(voice => ({
          ...voice, events: voice.events.map(event => ({
            ...event, ...(event.chordSymbol && { chordSymbol: shiftChord(event.chordSymbol) }),
            notes: event.notes.map(note => ({ ...note, pitch: shiftPitch(note.pitch) })),
          })),
        })),
      })),
    })),
  }
}

export function transposeChord(chord: string, offset: number, signature: ScoreKeySignature): string {
  if (!offset) return chord
  const names = namesForSignature(signature)
  return chord.replace(/(^|\/)([A-G][#b]?)/g,
    (_, prefix: string, name: string) => prefix + names[chroma(noteValue(name) + offset)])
}
