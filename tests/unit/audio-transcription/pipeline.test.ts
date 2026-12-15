import { describe, expect, test } from 'vitest'
import {
  buildAudioScorePipeline,
  buildViewerCommand,
  resolveAudioScorePaths,
} from '../../../shared/audio-transcription/pipeline'

describe('audioScorePipeline', () => {
  test('test_resolveAudioScorePaths_when_output_has_spaces_then_returns_deterministic_layout', () => {
    // Arrange
    const outputDirectory = '/tmp/My Score Output'

    // Act
    const paths = resolveAudioScorePaths(outputDirectory)

    // Assert
    expect(paths).toEqual({
      outputDirectory,
      workDirectory: '/tmp/My Score Output/work',
      normalizedInputDirectory: '/tmp/My Score Output/work/input',
      normalizedAudio: '/tmp/My Score Output/work/input/normalized.wav',
      stemsDirectory: '/tmp/My Score Output/work/stems',
      pianoStem: '/tmp/My Score Output/work/stems/normalized_piano.wav',
      vocalsStem: '/tmp/My Score Output/work/stems/normalized_vocals.wav',
      midi: '/tmp/My Score Output/piano.mid',
      structureDirectory: '/tmp/My Score Output/work/structure',
      structure: '/tmp/My Score Output/work/structure/normalized.json',
      demixDirectory: '/tmp/My Score Output/work/allinone-demix',
      spectrogramDirectory: '/tmp/My Score Output/work/allinone-spec',
      notes: '/tmp/My Score Output/work/notes.json',
      pitchEnergy: '/tmp/My Score Output/work/pitch-energy.json',
      cleanedNotes: '/tmp/My Score Output/work/cleaned-notes.json',
      lyrics: '/tmp/My Score Output/work/lyrics.json',
      pianoAudio: '/tmp/My Score Output/piano.flac',
      score: '/tmp/My Score Output/score.json',
      report: '/tmp/My Score Output/report.json',
      viewer: '/tmp/My Score Output/index.html',
    })
  })

  test('test_buildAudioScorePipeline_when_paths_have_spaces_then_preserves_argument_boundaries', () => {
    // Arrange
    const inputPath = '/music/Sonance Recording.wav'

    // Act
    const commands = buildAudioScorePipeline({
      inputPath,
      outputDirectory: '/tmp/My Score Output',
      pythonExecutable: '/tmp/audio venv/bin/python',
      modelsDirectory: '/tmp/model weights',
      projectDirectory: '/project root',
      caFile: '/tmp/audio venv/certifi.pem',
      separationDevice: 'mps',
    })

    // Assert
    expect(commands.map(command => command.stage)).toEqual([
      'normalize-audio',
      'separate-piano',
      'transcribe-midi',
      'analyze-structure',
      'export-midi-notes',
      'export-pitch-energy',
      'transcribe-lyrics',
      'encode-piano',
    ])
    expect(commands[0]).toMatchObject({
      executable: 'ffmpeg',
      args: expect.arrayContaining([inputPath, '/tmp/My Score Output/work/input/normalized.wav']),
    })
    expect(commands[1]).toMatchObject({
      executable: '/tmp/audio venv/bin/bs-roformer-infer',
      args: expect.arrayContaining(['--models_dir', '/tmp/model weights', '--device', 'mps']),
    })
    expect(commands[2]).toMatchObject({
      executable: '/tmp/audio venv/bin/transkun',
      args: [
        '/tmp/My Score Output/work/stems/normalized_piano.wav',
        '/tmp/My Score Output/piano.mid',
        '--device',
        'cpu',
      ],
    })
    expect(commands[3]?.environment).toEqual({
      SSL_CERT_FILE: '/tmp/audio venv/certifi.pem',
      HF_HOME: '/tmp/model weights/huggingface',
      HF_HUB_CACHE: '/tmp/model weights/huggingface/hub',
      TORCH_HOME: '/tmp/model weights/torch',
    })
    expect(commands[4]).toMatchObject({
      executable: '/tmp/audio venv/bin/python',
      args: [
        '/project root/scripts/audio-score/export-midi-notes.py',
        '--input',
        '/tmp/My Score Output/piano.mid',
        '--output',
        '/tmp/My Score Output/work/notes.json',
      ],
    })
    expect(commands[5]).toMatchObject({
      executable: '/tmp/audio venv/bin/python',
      args: [
        '/project root/scripts/audio-score/export-pitch-energy.py',
        '--input',
        '/tmp/My Score Output/work/stems/normalized_piano.wav',
        '--output',
        '/tmp/My Score Output/work/pitch-energy.json',
        '--midi',
        Array.from({ length: 88 }, (_, i) => 21 + i).join(','),
      ],
    })
    expect(commands[7]).toMatchObject({
      executable: 'ffmpeg',
      args: expect.arrayContaining(['-i', '/tmp/My Score Output/work/stems/normalized_piano.wav',
        '-c:a', 'flac', '-sample_fmt', 's16', '/tmp/My Score Output/piano.flac']),
    })
    expect(commands[6]).toMatchObject({
      executable: '/tmp/audio venv/bin/python',
      args: [
        '/project root/scripts/audio-score/transcribe-lyrics.py',
        '--input',
        '/tmp/My Score Output/work/stems/normalized_vocals.wav',
        '--output',
        '/tmp/My Score Output/work/lyrics.json',
        '--model',
        'turbo',
        '--model-cache',
        '/tmp/model weights/whisper',
      ],
    })
  })

  test('test_buildViewerCommand_when_viewer_is_enabled_then_returns_vite_command', () => {
    // Arrange
    const paths = resolveAudioScorePaths('/tmp/My Score Output')

    // Act
    const command = buildViewerCommand(paths, true)

    // Assert
    expect(command).toEqual({
      stage: 'build-viewer',
      executable: 'npm',
      args: ['run', 'audio:score:viewer'],
      environment: {
        AUDIO_SCORE_DATA: '/tmp/My Score Output/score.json',
        AUDIO_SCORE_VIEWER_OUT: '/tmp/My Score Output',
      },
    })
  })

  test('test_buildViewerCommand_when_viewer_is_disabled_then_returns_null', () => {
    // Arrange
    const paths = resolveAudioScorePaths('/tmp/My Score Output')

    // Act
    const command = buildViewerCommand(paths, false)

    // Assert
    expect(command).toBeNull()
  })
})

test('test_buildAudioScorePipeline_when_web_upload_then_limits_decoding_without_trimming_to_60_seconds', () => {
  // Arrange
  const config = {
    inputPath: 'song.wav', outputDirectory: '/tmp/out', pythonExecutable: 'python',
    modelsDirectory: '/models', projectDirectory: '/app', caFile: 'cert.pem', separationDevice: 'cpu',
  } as const
  // Act
  const [normalize, ...rest] = buildAudioScorePipeline({ ...config, upload: true })
  const [local, ...localRest] = buildAudioScorePipeline(config)
  // Assert
  expect(normalize!.stage).toBe('normalize-audio')
  expect(normalize!.args.join(' ')).toContain('-i song.wav -t 61 ')
  expect(local!.args).not.toContain('-t')
  expect(rest).toEqual(localRest)
})
