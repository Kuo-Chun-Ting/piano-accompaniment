import { MAX_AUDIO_SECONDS, MAX_AUDIO_UPLOAD_BYTES } from '../audio-transcription/job'
import { uploadWavError } from '../audio-transcription/uploadWav'

/** The selected interval is [offset, offset + frames), expressed in sample frames. */
export function encodeClip(channels: Float32Array[], rate: number, offset: number, frames: number): Uint8Array<ArrayBuffer> {
  const count = channels.length
  const bytes = frames * count * 2
  if (![1, 2].includes(count) || ![44100, 48000].includes(rate) || !Number.isInteger(offset) || offset < 0
    || !Number.isInteger(frames) || frames < 1 || frames > rate * MAX_AUDIO_SECONDS || bytes + 44 > MAX_AUDIO_UPLOAD_BYTES
    || channels.some(channel => channel.length < offset + frames)) throw new Error('incomplete')

  const output = new Uint8Array(bytes + 44)
  const view = new DataView(output.buffer)
  const tag = (at: number, name: string) => output.set(new TextEncoder().encode(name), at)
  tag(0, 'RIFF')
  view.setUint32(4, bytes + 36, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, count, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * count * 2, true)
  view.setUint16(32, count * 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, bytes, true)
  let audible = false
  let index = 44
  for (let i = offset; i < offset + frames; i++) {
    for (const channel of channels) {
      const sample = channel[i]!
      if (!Number.isFinite(sample)) throw new Error('incomplete')
      const value = Math.round(Math.max(-1, Math.min(1, sample)) * 32767)
      if (value) audible = true
      view.setInt16(index, value, true)
      index += 2
    }
  }
  if (!audible) throw new Error('silent')
  if (index !== output.length || uploadWavError(output, output.length)) throw new Error('incomplete')
  return output
}
