const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
const naturals = [0, 2, 4, 5, 7, 9, 11]
export const sharpNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const flatNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
export const chroma = (value: number) => ((value % 12) + 12) % 12

function letterIndex(name: string): number {
  return letters.indexOf(name[0] as typeof letters[number])
}

export function noteValue(name: string): number {
  return naturals[letterIndex(name)]! + (name.endsWith('#') ? 1 : name.endsWith('b') ? -1 : 0)
}

export function pitchToMidi(pitch: string): number {
  const match = /^([A-G][#b]?)(\d+)$/.exec(pitch)
  return match ? (Number(match[2]) + 1) * 12 + noteValue(match[1]!) : NaN
}

export function spellPitch(midi: number, names: readonly string[]): string {
  const name = names[chroma(midi)]!
  return name + String((midi - noteValue(name)) / 12 - 1)
}

export function namesForSignature(signature: string): string[] {
  const names = [...(signature.includes('b') || signature === 'F' ? flatNames : sharpNames)]
  for (const [degree, interval] of naturals.entries()) {
    const target = chroma(noteValue(signature) + interval)
    const letter = (letterIndex(signature) + degree) % 7
    const difference = chroma(target - naturals[letter]!)
    names[target] = letters[letter]! + (difference === 1 ? '#' : difference === 11 ? 'b' : '')
  }
  return names
}
