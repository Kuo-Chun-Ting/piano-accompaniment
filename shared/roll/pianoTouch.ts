import { sharpNames, spellPitch } from '../arrangement/pitch'
import { PIANO_SAMPLE_URLS } from '../audio/pianoSamples'

export type PianoTouch = { load: (keys: number[]) => void, strike: (midi: number, strength: number) => void, stop: () => void, dispose: () => void }

const LOWEST_SAMPLE = 24

/** Sounds single keys under the hand. Scheduled playback stays with usePianoPlayback. */
export function createPianoTouch(output: (context: AudioContext) => AudioNode): PianoTouch {
  let context: AudioContext | undefined
  const active = new Set<AudioBufferSourceNode>()
  let generation = 0
  const buffers = new Map<number, Promise<AudioBuffer>>()

  function audio(): AudioContext {
    context ??= new AudioContext()
    return context
  }

  function sample(midi: number): Promise<AudioBuffer> {
    let buffer = buffers.get(midi)
    if (!buffer) {
      buffer = fetch(PIANO_SAMPLE_URLS[spellPitch(midi, sharpNames)]!)
        .then(response => response.arrayBuffer())
        .then(bytes => audio().decodeAudioData(bytes))
      buffer.catch(() => buffers.delete(midi))
      buffers.set(midi, buffer)
    }
    return buffer
  }

  function load(keys: number[]): void {
    for (const midi of new Set(keys)) if (midi >= LOWEST_SAMPLE) void sample(midi).catch(() => {})
  }

  function strike(midi: number, strength: number): void {
    if (midi < LOWEST_SAMPLE) return
    const player = audio()
    void player.resume()
    const request = generation
    const asked = performance.now()
    void sample(midi).then(buffer => {
      // A key that is still loading must not answer long after the touch.
      if (request !== generation || performance.now() - asked > 250) return
      const source = player.createBufferSource()
      const gain = player.createGain()
      const now = player.currentTime
      source.buffer = buffer
      gain.gain.setValueAtTime(strength, now)
      gain.gain.setTargetAtTime(0, now + 0.18, 0.22)
      source.connect(gain).connect(output(player))
      active.add(source)
      source.addEventListener('ended', () => active.delete(source), { once: true })
      source.start(now)
      source.stop(now + 1.6)
    }).catch(() => {})
  }

  function stop(): void {
    generation++
    for (const source of active) source.stop()
    active.clear()
  }

  function dispose(): void {
    stop()
    void context?.close()
  }

  return { load, strike, stop, dispose }
}
