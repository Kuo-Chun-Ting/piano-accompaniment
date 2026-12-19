import type { ErrorCode } from '../ui/language'

export interface ScoreErrorGroup {
  code: ErrorCode
  params: Record<string, number>
  titles: string[]
}

interface ScoreErrorOptions {
  params?: Record<string, number>
  entry?: number
  groups?: ScoreErrorGroup[]
}

export class ScoreError extends Error {
  readonly params: Record<string, number>
  readonly entry?: number
  readonly groups?: ScoreErrorGroup[]

  constructor(readonly code: ErrorCode, options: ScoreErrorOptions = {}) {
    super(code)
    this.params = options.params ?? {}
    this.entry = options.entry
    this.groups = options.groups
  }
}

export function asScoreError(cause: unknown, fallback: ErrorCode): ScoreError {
  return cause instanceof ScoreError ? cause : new ScoreError(fallback)
}
