export const SCORE_SYSTEM_LAYOUT = {
  height: 332,
  trebleStaveY: 56,
  bassStaveY: 166,
  chordBaselineY: 28,
} as const


export type ScoreBeatPosition = { beat: number; x: number }

export function getScoreCueX(beat: number, positions: ScoreBeatPosition[]): number {
  const nextIndex = positions.findIndex(position => position.beat >= beat)
  if (nextIndex < 0) return positions.at(-1)!.x
  const next = positions[nextIndex]!
  if (nextIndex === 0 || next.beat === beat) return next.x
  const previous = positions[nextIndex - 1]!
  return previous.x + (next.x - previous.x) * (beat - previous.beat) / (next.beat - previous.beat)
}
