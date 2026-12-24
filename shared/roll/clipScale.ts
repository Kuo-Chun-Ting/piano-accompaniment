const STEPS = [1, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600]
/** Two printed times must not run into each other. */
const LEAST_PIXELS = 46
/** Room for the last number before the end of the scale. */
const NUMBER_PIXELS = 32

/** Seconds that get a printed mark on the timeline. */
export function scaleMarks(duration: number, width: number): number[] {
  if (width <= 0) return []
  const pixels = width / duration
  const step = STEPS.find(seconds => seconds * pixels >= LEAST_PIXELS) ?? STEPS.at(-1)!
  return Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step)
    .filter(mark => (duration - mark) * pixels >= NUMBER_PIXELS)
}
