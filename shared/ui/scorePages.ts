/** A score row's vertical extent on the sheet, in sheet pixels. */
export interface ScoreRowBox {
  top: number
  bottom: number
}

/** A page of the sheet: the part from `start` to `end`, beginning with row `firstRow`. */
export interface ScorePage {
  start: number
  end: number
  firstRow: number
}

/**
 * Splits rows into pages no taller than `height`, breaking only between rows.
 * The first page starts at the top of the sheet so it keeps the title; a row taller than a page gets one to itself.
 */
export function paginateScore(rows: ScoreRowBox[], height: number, margin: number): ScorePage[] {
  const pages: ScorePage[] = []
  for (let first = 0; first < rows.length;) {
    const start = pages.length === 0 ? 0 : rows[first]!.top - margin
    let last = first
    while (last + 1 < rows.length && rows[last + 1]!.bottom + margin <= start + height) last++
    pages.push({ start, end: rows[last]!.bottom + margin, firstRow: first })
    first = last + 1
  }
  return pages
}

/** Index of the page that contains row `row`. */
export function findScorePage(pages: ScorePage[], row: number): number {
  return Math.max(0, pages.findLastIndex(page => page.firstRow <= row))
}
