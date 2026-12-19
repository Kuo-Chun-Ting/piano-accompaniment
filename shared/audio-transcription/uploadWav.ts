import { MAX_AUDIO_SECONDS } from './job'

export const WAV_HEADER_BYTES = 64 * 1024
export const AUDIO_DURATION_ERROR = `Choose a WAV file up to ${MAX_AUDIO_SECONDS} seconds long.`

export class UploadDurationError extends Error {
  static readonly exitCode = 65
  constructor() { super(AUDIO_DURATION_ERROR) }
}

function tag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4))
}

export function uploadWavError(header: Uint8Array, fileSize: number): 'INVALID_WAV' | 'WAV_TOO_LONG' | undefined {
  if (!['RIFF', 'RF64'].includes(tag(header, 0)) || tag(header, 8) !== 'WAVE') {
    return 'INVALID_WAV'
  }
  const duration = wavDuration(header, fileSize)
  if (duration !== undefined && duration > MAX_AUDIO_SECONDS) return 'WAV_TOO_LONG'
}

/** Only trust complete PCM/float chunk descriptions for early rejection.
 * RF64, compressed audio and headers beyond the prefix need the decoder. */
export function wavDuration(bytes: Uint8Array, fileSize: number): number | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (tag(bytes, 0) !== 'RIFF' || tag(bytes, 8) !== 'WAVE') return

  let rate = 0
  let frameBytes = 0
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const size = view.getUint32(offset + 4, true)
    const start = offset + 8
    if (start + size > fileSize) return
    const chunk = tag(bytes, offset)
    if (chunk === 'fmt ') {
      if (size < 16 || start + size > bytes.length) return
      let format = view.getUint16(start, true)
      if (format === 0xfffe && size >= 40) format = view.getUint16(start + 24, true)
      if (format !== 1 && format !== 3) return
      rate = view.getUint32(start + 4, true)
      frameBytes = view.getUint16(start + 12, true)
    } else if (chunk === 'data') {
      if (!rate || !frameBytes || !size || size % frameBytes) return
      return size / frameBytes / rate
    }
    offset = start + size + (size % 2)
  }
}

export function validateNormalizedUpload(wav: Uint8Array): void {
  const duration = wavDuration(wav, wav.length)
  if (!duration) throw new Error('Invalid normalized WAV.')
  if (duration > MAX_AUDIO_SECONDS) throw new UploadDurationError()
}
