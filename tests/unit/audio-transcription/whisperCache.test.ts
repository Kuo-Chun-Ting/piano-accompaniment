import { expect, test, vi } from 'vitest'
import { withWhisperCache } from '../../../scripts/whisperCache'
import { buildAudioScorePipeline } from '../../../shared/audio-transcription/pipeline'

function pipeline() {
  return buildAudioScorePipeline({
    inputPath: 'song.wav', outputDirectory: '/out', pythonExecutable: 'python',
    modelsDirectory: '/models', projectDirectory: '/app', caFile: 'cert.pem', separationDevice: 'cpu',
  })
}

test('test_withWhisperCache_when_copy_pending_then_runs_separation_and_waits_only_at_lyrics', async () => {
  // Arrange
  const commands = pipeline()
  const copy = Promise.withResolvers<string>()
  const mock_prepare = vi.fn(() => copy.promise)
  const stages = withWhisperCache(commands, mock_prepare)

  // Act & Assert
  expect((await stages.next()).value).toEqual(commands[0])
  expect(mock_prepare).not.toHaveBeenCalled()
  for (const command of commands.slice(1, 6)) {
    expect((await stages.next()).value).toEqual(command)
    expect(mock_prepare).toHaveBeenCalledTimes(1)
  }
  const lyrics = stages.next()
  copy.resolve('/tmp/cache/whisper')
  expect((await lyrics).value?.args.slice(-2)).toEqual(['--model-cache', '/tmp/cache/whisper'])
  expect((await stages.next()).value).toEqual(commands[7])
})

test('test_withWhisperCache_when_separation_fails_then_aborts_copy_and_preserves_error', async () => {
  // Arrange
  const failure = new Error('separation failed')
  const copy = Promise.withResolvers<string>()
  const mock_prepare = vi.fn((_signal: AbortSignal) => copy.promise)

  // Act
  async function run(): Promise<void> {
    for await (const command of withWhisperCache(pipeline(), mock_prepare)) {
      if (command.stage === 'separate-piano') throw failure
    }
  }

  // Assert
  await expect(run()).rejects.toBe(failure)
  expect(mock_prepare.mock.calls[0]?.[0]?.aborted).toBe(true)
})

test('test_withWhisperCache_when_copy_fails_then_keeps_mounted_model', async () => {
  // Arrange
  const commands = pipeline()
  const stub_prepare = async (): Promise<string> => { throw new Error('disk full') }

  // Act
  const result = await Array.fromAsync(withWhisperCache(commands, stub_prepare))

  // Assert
  expect(result).toEqual(commands)
})

test('test_withWhisperCache_when_no_cache_configured_then_preserves_local_pipeline', async () => {
  // Arrange
  const commands = pipeline()

  // Act
  const result = await Array.fromAsync(withWhisperCache(commands))

  // Assert
  expect(result).toEqual(commands)
})
