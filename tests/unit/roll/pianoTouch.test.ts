import { afterEach, expect, test, vi } from 'vitest'
import { createPianoTouch } from '../../../shared/roll/pianoTouch'

afterEach(() => { vi.unstubAllGlobals() })

const stub_output = {} as AudioNode

/** The test browser has no audio device. `started` waits for the first key that sounds. */
function installAudio(decode = vi.fn().mockResolvedValue({})) {
  const source = { connect: vi.fn().mockReturnThis(), addEventListener: vi.fn(), start: vi.fn(), stop: vi.fn() }
  const started = Promise.withResolvers<void>()
  source.start.mockImplementation(() => started.resolve())
  vi.stubGlobal('fetch', vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })))
  vi.stubGlobal('AudioContext', class {
    currentTime = 1
    resume = vi.fn()
    close = vi.fn()
    createBufferSource = () => source
    createGain = () => ({ gain: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() } })
    decodeAudioData = decode
  })
  return { source, started: started.promise }
}

test('test_PianoTouch_when_stopped_then_silences_active_keys_and_discards_late_samples', async () => {
  // Arrange
  const pending = Promise.withResolvers<AudioBuffer>()
  const decode = vi.fn().mockResolvedValueOnce({}).mockReturnValue(pending.promise)
  const { source, started } = installAudio(decode)
  const touch = createPianoTouch(() => stub_output)
  try {
    touch.strike(60, .5)
    touch.strike(62, .5)
    await started
    expect(decode).toHaveBeenCalledTimes(2)
    source.stop.mockClear()
    // Act
    touch.stop()
    pending.resolve({} as AudioBuffer)
    await new Promise(resolve => setImmediate(resolve))
    // Assert
    expect(source.stop).toHaveBeenCalledWith()
    expect(source.start).toHaveBeenCalledTimes(1)
  } finally { touch.dispose() }
})

test('test_PianoTouch_when_key_is_struck_then_sounds_through_the_given_output', async () => {
  // Arrange
  const { source, started } = installAudio()
  const mock_output = vi.fn(() => stub_output)
  const touch = createPianoTouch(mock_output)
  try {
    // Act
    touch.strike(60, .5)
    await started

    // Assert
    expect(mock_output).toHaveBeenCalledExactlyOnceWith(expect.any(AudioContext))
    expect(source.connect).toHaveBeenLastCalledWith(stub_output)
  } finally { touch.dispose() }
})
