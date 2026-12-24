// A bookmark follows the bar when a spread collapses to one page.
export function leafIndex(starts: number[], bar: number, width: number): number {
  const next = starts.findIndex(start => start > bar)
  const leaf = Math.max(0, (next < 0 ? starts.length : next) - 1)
  return leaf - leaf % width
}
