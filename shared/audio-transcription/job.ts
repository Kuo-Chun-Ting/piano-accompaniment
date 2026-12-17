import type { ScoreData } from '../schemas/scoreData'

export const MAX_AUDIO_UPLOAD_BYTES = 25_000_000
export const MAX_AUDIO_SECONDS = 60
export const AUDIO_SIZE_ERROR = 'Choose a non-empty WAV file up to 25 MB.'
export const AUDIO_BUSY_MESSAGE = 'We’re processing another file. Please try again later. To stay within Azure’s free allowance, we use a server that can process one file at a time.'

export interface AudioScoreJob {
  id: string
  title: string
  status: 'uploading' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  stage: string
  error?: string
  result?: ScoreData
}

export function isJobActive(job: AudioScoreJob | null): boolean {
  return job?.status === 'running' || job?.status === 'uploading'
}

export const AUDIO_SCORE_PHASES = [
  'Uploading audio…', 'Separating piano…', 'Recognizing notes…',
  'Recognizing lyrics…', 'Creating score…',
] as const

const STAGE_PHASES: Record<string, number> = {
  uploading: 0,
  starting: 1,
  'check-environment': 1,
  'normalize-audio': 1,
  'separate-piano': 1,
  'transcribe-midi': 2,
  'analyze-structure': 2,
  'export-midi-notes': 2,
  'export-pitch-energy': 2,
  'transcribe-lyrics': 3,
  'encode-piano': 4,
  'build-score': 4,
}

export function audioScorePhase(stage: string): number {
  return STAGE_PHASES[stage] ?? -1
}

export function audioScoreStageLabel(stage: string): string {
  if (['starting', 'check-environment', 'normalize-audio'].includes(stage)) return 'Preparing audio…'
  return AUDIO_SCORE_PHASES[audioScorePhase(stage)] ?? 'Processing audio…'
}
