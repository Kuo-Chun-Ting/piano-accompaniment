import { pitchToMidi, sharpNames, spellPitch } from '../arrangement/pitch'

const SAMPLE_BASE_URL = 'https://cdn.jsdelivr.net/npm/tonejs-instrument-piano-mp3@1.1.2/'
export const PIANO_SAMPLE_URLS: Readonly<Record<string, string>> = Object.freeze(buildSampleUrls())

export function normalizeSamplePitch(pitch: string): string {
  const midi = pitchToMidi(pitch)
  return Number.isFinite(midi) ? spellPitch(midi, sharpNames) : pitch
}

function buildSampleUrls(): Record<string, string> {
  const urls: Record<string, string> = {}

  for (let octave = 1; octave <= 7; octave += 1) {
    sharpNames.forEach((noteName) => addSampleUrl(urls, noteName, octave))
  }

  addSampleUrl(urls, 'C', 8)
  return urls
}

function addSampleUrl(urls: Record<string, string>, noteName: string, octave: number): void {
  const pitch = `${noteName}${octave}`
  const filename = `${noteName.replace('#', 's')}${octave}.mp3`
  urls[pitch] = `${SAMPLE_BASE_URL}${filename}`
}
