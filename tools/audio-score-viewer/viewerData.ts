import { z } from 'zod'
import type { ScoreVersion } from '../../shared/arrangement/types'
import type { ReferenceAudio } from '../../shared/audio/referenceAudio'

const pitch = z.string().regex(/^[A-G](?:#|b)?\d$/)
const location = { id: z.string().min(1), at: z.number().nonnegative() }
const noteLocation = { ...location, staff: z.enum(['treble', 'bass']), pitch }
const SuggestionSchema = z.discriminatedUnion('kind', [
  z.object({ ...noteLocation, kind: z.literal('repeat'), bridgeFrom: z.number().nonnegative().optional() }),
  z.object({ ...noteLocation, kind: z.literal('pitch'), chord: z.string(), candidates: z.array(pitch) }),
  z.object({ ...location, kind: z.literal('pedal'), start: z.number().nonnegative(), end: z.number().positive(), chord: z.string() }),
])

const ScoreNoteSchema = z.object({
  pitch,
  finger: z.number().int().min(1).max(5).optional(),
  tieToNext: z.boolean().optional(),
  tieFromPrevious: z.boolean().optional(),
})

const ScoreEventSchema = z.object({
  startBeat: z.number().min(1).max(4.75).describe('Beat within this measure, starting at 1.'),
  durationBeats: z.union([
    z.literal(0.25),
    z.literal(0.5),
    z.literal(0.75),
    z.literal(1),
    z.literal(1.5),
    z.literal(2),
    z.literal(3),
    z.literal(4),
  ]),
  notes: z.array(ScoreNoteSchema).describe('Simultaneous notes. Use an empty array for a rest.'),
  isSpacer: z.literal(true).optional(),
  chordSymbol: z.string().optional(),
})

const ScoreVoiceSchema = z.object({
  id: z.string().min(1),
  events: z.array(ScoreEventSchema).min(1).describe('Consecutive events filling exactly four beats, including rests.'),
}).superRefine((voice, context) => {
  let expectedStartBeat = 1
  voice.events.forEach((event, index) => {
    if (event.startBeat !== expectedStartBeat) {
      context.addIssue({
        code: 'custom',
        path: ['events', index, 'startBeat'],
        message: 'Voice events must be sequential',
      })
    }
    expectedStartBeat += event.durationBeats
  })
  if (expectedStartBeat !== 5) {
    context.addIssue({
      code: 'custom',
      path: ['events'],
      message: 'Voice must fill four beats',
    })
  }
})

const ScoreStaffSchema = z.object({
  id: z.enum(['treble', 'bass']),
  clef: z.enum(['treble', 'bass']),
  voices: z.array(ScoreVoiceSchema).min(1),
}).refine(staff => staff.id === staff.clef, {
  message: 'Staff id and clef must match',
})

export const ScoreMeasureSchema = z.object({
  sectionId: z.string().min(1),
  sectionLabel: z.string().min(1),
  index: z.number().int().positive(),
  chordSymbols: z.array(z.string()),
  chords: z.array(z.object({ startBeat: z.number().min(1).max(4.75).describe('Beat within this measure, starting at 1.'), symbol: z.string() })).optional(),
  lyrics: z.array(z.object({
    startBeat: z.number().min(1).max(4.5),
    text: z.string(),
    joinPrevious: z.string().optional(),
    wordLink: z.enum(['', '-']).optional(),
  })),
  intensity: z.enum(['soft', 'medium', 'strong']),
  staves: z.array(ScoreStaffSchema).length(2).describe('One treble and one bass staff. The clef must match the staff id.'),
}).superRefine((measure, context) => {
  const ids = new Set(measure.staves.map(staff => staff.id))
  if (!ids.has('treble') || !ids.has('bass')) {
    context.addIssue({
      code: 'custom',
      path: ['staves'],
      message: 'Measure must contain treble and bass staves',
    })
  }
})

const ScorePedalIntervalSchema = z.object({
  startBeatOffset: z.number().nonnegative().describe('Beats from the beginning of the score, starting at 0.'),
  endBeatOffset: z.number().positive().describe('Release after the start offset, measured from beat 0 of the score.'),
}).refine(interval => interval.endBeatOffset > interval.startBeatOffset, {
  message: 'Pedal interval must end after it starts',
})

const ScoreKeySignatureSchema = z.enum([
  'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#',
  'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb',
])

const ReferenceAudioSchema = z.object({
  src: z.string().trim().min(1),
  // A full notated pickup bar may begin before the recording.
  scoreStartSeconds: z.number(),
  sourceBpm: z.number().positive(),
  firstNoteSeconds: z.number().nonnegative().optional(),
  beatSeconds: z.array(z.number()).min(1),
})

export const ViewerScoreDataSchema = z.object({
  title: z.string().trim().min(1),
  tempo: z.number().int().positive().describe('Tempo in beats per minute.'),
  version: z.object({
    level: z.enum(['easy', 'rich']),
    suggestions: z.array(SuggestionSchema).optional(),
    playbackStartBeat: z.number().nonnegative().optional(),
    measures: z.array(ScoreMeasureSchema).min(1),
    keySignature: ScoreKeySignatureSchema.optional(),
    pedalIntervals: z.array(ScorePedalIntervalSchema).optional(),
  }),
  referenceAudio: ReferenceAudioSchema.optional().describe('Omit when transcribing music. Only full project files require embedded audio.'),
})

export type ViewerScoreData = {
  title: string
  tempo: number
  version: ScoreVersion
  referenceAudio?: ReferenceAudio
}

export function parseViewerData(value: unknown): ViewerScoreData {
  const result = ViewerScoreDataSchema.safeParse(value)
  if (!result.success) {
    throw new Error(`Viewer score data is invalid: ${z.prettifyError(result.error)}`)
  }

  return result.data
}
