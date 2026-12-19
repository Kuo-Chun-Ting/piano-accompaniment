import { ScoreError } from '../score-library/scoreError'
export type PdfSystemPlacement = { index: number; y: number }

export function paginateScoreSystems(
  heights: number[], availableHeight: number, headingHeight: number, gap: number,
): PdfSystemPlacement[][] {
  const pages: PdfSystemPlacement[][] = [[]]
  let y = headingHeight
  heights.forEach((height, index) => {
    if (!Number.isFinite(height) || height <= 0 || height > availableHeight) {
      throw new ScoreError('tooTall')
    }
    if (y + height > availableHeight) {
      pages.push([])
      y = 0
    }
    pages[pages.length - 1]!.push({ index, y })
    y += height + gap
  })
  return pages
}

export function splitPdfSystem(
  top: number, height: number, pageHeight: number, lineTops: number[],
): Array<{ top: number; height: number }> {
  const bottom = top + height
  const slices = []
  let start = top
  let previous = top
  for (const next of [...lineTops, bottom]) {
    if (next - start > pageHeight) {
      if (previous === start || next - previous > pageHeight) throw new ScoreError('tooTall')
      slices.push({ top: start, height: previous - start })
      start = previous
    }
    previous = next
  }
  slices.push({ top: start, height: bottom - start })
  return slices
}

export function wrapScoreText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const token of text.match(/\s*\S+/gu) ?? []) {
    if (line && measure(line + token) <= width) {
      line += token
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const character of token.trimStart()) {
      if (line && measure(line + character) > width) {
        lines.push(line)
        line = ''
      }
      line += character
    }
  }
  if (line) lines.push(line)
  return lines
}
