const QUIETEST = 0.02
const DECODE_RATE = 48_000

/** The loudest sample of each slice across all channels. */
export function readPeaks(channels: Float32Array[], count: number): number[] {
  const length = channels[0]?.length ?? 0
  return Array.from({ length: count }, (_, slice) => {
    const from = Math.floor(slice * length / count)
    const to = Math.max(from + 1, Math.floor((slice + 1) * length / count))
    return channels.reduce((peak, samples) => Math.max(peak, loudest(samples, from, to)), 0)
  })
}

function loudest(samples: Float32Array, from: number, to: number): number {
  let peak = 0
  for (let i = from; i < Math.min(to, samples.length); i++) peak = Math.max(peak, Math.abs(samples[i]!))
  return peak
}

/** One upright stroke per slice in a box two units high. Slices not recorded yet stay blank. */
export function wavePath(peaks: (number | undefined)[]): string {
  return peaks.map((peak, index) => {
    if (peak === undefined) return ''
    const reach = Math.max(QUIETEST, Math.min(1, peak))
    return `M${index + 0.5} ${round(1 - reach)}V${round(1 + reach)}`
  }).join('')
}

export async function readFilePeaks(file: Blob, count: number): Promise<number[]> {
  const context = new OfflineAudioContext(1, 1, DECODE_RATE)
  const audio = await context.decodeAudioData(await file.arrayBuffer())
  return readPeaks(Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)), count)
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}
