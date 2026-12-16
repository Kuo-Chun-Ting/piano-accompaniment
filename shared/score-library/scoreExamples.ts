export const scoreExamples = [
  { slug: 'greensleeves', title: 'Greensleeves', label: 'Piano melody', seconds: 33.5 },
  { slug: 'gymnopedie', title: 'Gymnopédie No. 1', label: 'Piano with chords', seconds: 44 },
  { slug: 'unify', title: 'Unify', label: 'Vocals with band', seconds: 47 },
] as const

export type ScoreExample = typeof scoreExamples[number]
export type ExamplePreview = ScoreExample & { file: File }

const EXAMPLE_ID_PREFIX = 'example-'

export function createExampleId(slug: ScoreExample['slug']): string {
  return EXAMPLE_ID_PREFIX + slug
}

export function isExampleId(id: string): boolean {
  return id.startsWith(EXAMPLE_ID_PREFIX)
}
