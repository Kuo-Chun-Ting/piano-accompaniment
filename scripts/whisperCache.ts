import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { PipelineCommand } from '../shared/audio-transcription/pipeline'

export async function* withWhisperCache(
  commands: PipelineCommand[],
  prepare?: (signal: AbortSignal) => Promise<string>,
): AsyncGenerator<PipelineCommand, void> {
  const controller = new AbortController()
  let pending: Promise<string | undefined> | undefined
  try {
    for (const command of commands) {
      if (command.stage === 'separate-piano' && prepare) {
        pending = prepare(controller.signal).catch((error: unknown) => {
          if (!controller.signal.aborted) console.warn('Whisper cache unavailable, using mounted model:', error)
          return undefined
        })
      }
      if (command.stage !== 'transcribe-lyrics' || !pending) {
        yield command
        continue
      }
      const directory = await pending
      pending = undefined
      const args = command.args.map((arg, i) => command.args[i - 1] === '--model-cache' ? directory ?? arg : arg)
      yield { ...command, args }
    }
  } finally {
    // A failed stage closes the iterator before lyric recognition consumes the copy.
    if (pending) controller.abort()
  }
}

export async function prepareWhisperCache(
  projectDirectory: string, pythonExecutable: string, modelsDirectory: string, signal: AbortSignal,
): Promise<string> {
  const cache = join(tmpdir(), 'piano-whisper')
  const { stdout } = await promisify(execFile)(pythonExecutable, [
    join(projectDirectory, 'scripts/audio-score/prepare-models.py'),
    '--cache-whisper', modelsDirectory, cache,
  ], { signal, timeout: 120_000 })
  process.stdout.write(stdout)
  return join(cache, 'whisper')
}
