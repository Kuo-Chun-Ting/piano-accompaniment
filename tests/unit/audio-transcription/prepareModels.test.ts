import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, expect, test } from 'vitest'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []
const script = resolve('scripts/audio-score/prepare-models.py')

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory =>
    rm(directory, { recursive: true, force: true })))
})

test('test_prepareModels_when_cache_is_missing_then_downloads_and_verifies_weights', async () => {
  // Arrange
  const fixture = await createFixture()

  // Act
  const result = await runSetup(fixture)

  // Assert
  expect(await readFile(join(fixture.models, 'weights/model.bin'), 'utf8')).toBe('model parameters')
  expect(modelTimings(result.stdout)).toEqual([
    { stage: 'model-download', file: 'weights/model.bin', durationSeconds: expect.any(Number) },
    { stage: 'model-verify', file: 'weights/model.bin', durationSeconds: expect.any(Number) },
    { stage: 'models-ready', durationSeconds: expect.any(Number) },
  ])
})

test('test_prepareModels_when_cache_is_valid_then_verifies_without_downloading', async () => {
  // Arrange
  const fixture = await createFixture()
  await runSetup(fixture)
  await rm(fixture.source)

  // Act
  const result = await runSetup(fixture)

  // Assert
  expect(result.stdout).toContain('Models ready')
  expect(result.stdout).not.toContain('Downloading')
  expect(modelTimings(result.stdout).map(entry => entry.stage)).toEqual(['model-verify', 'models-ready'])
})

function modelTimings(stdout: string): { stage: string, file?: string, durationSeconds: number }[] {
  return stdout.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line))
}

test('test_prepareModels_when_cached_file_is_corrupt_then_replaces_it', async () => {
  // Arrange
  const fixture = await createFixture()
  await runSetup(fixture)
  await writeFile(join(fixture.models, 'weights/model.bin'), 'corrupt')

  // Act
  await runSetup(fixture)

  // Assert
  expect(await readFile(join(fixture.models, 'weights/model.bin'), 'utf8')).toBe('model parameters')
})

test('test_prepareModels_when_download_checksum_is_wrong_then_fails_without_publishing', async () => {
  // Arrange
  const fixture = await createFixture()
  await writeFile(fixture.source, 'truncated download')

  // Act & Assert
  await expect(deploy(fixture)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('SHA256 mismatch') })
  expect(await readdir(fixture.models)).not.toContain(await indexName(fixture))
  expect(await readdir(join(await release(fixture), 'weights'))).toEqual([])
})

test('test_prepareModels_when_download_is_unavailable_then_fails_and_can_retry', async () => {
  // Arrange
  const fixture = await createFixture()
  await rm(fixture.source)

  // Act & Assert
  await expect(runSetup(fixture)).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining('Model setup failed'),
  })
  await writeFile(fixture.source, 'model parameters')
  await runSetup(fixture)
  expect(await readFile(join(fixture.models, 'weights/model.bin'), 'utf8')).toBe('model parameters')
})

test('test_prepareModels_when_manifest_escapes_model_directory_then_rejects_it', async () => {
  // Arrange
  const fixture = await createFixture()
  await writeFile(fixture.manifest, JSON.stringify({ files: [{
    path: '../outside.bin', url: pathToFileURL(fixture.source).href, sha256: hash('model parameters'),
  }], references: [] }))

  // Act & Assert
  await expect(runSetup(fixture)).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining('outside model directory'),
  })
  await expect(readFile(join(fixture.directory, 'outside.bin'))).rejects.toMatchObject({ code: 'ENOENT' })
})

test('test_prepareModels_when_download_succeeds_then_publishes_pinned_cache_reference', async () => {
  // Arrange
  const fixture = await createFixture()
  await writeFile(fixture.manifest, JSON.stringify({ files: [{
    path: 'snapshots/revision/model.bin', url: pathToFileURL(fixture.source).href, sha256: hash('model parameters'),
  }], references: [{ path: 'refs/main', revision: 'revision' }] }))

  // Act
  await runSetup(fixture)

  // Assert
  expect(await readFile(join(fixture.models, 'refs/main'), 'utf8')).toBe('revision')
})

test('test_prepareModels_when_download_fails_then_preserves_previous_cache_reference', async () => {
  // Arrange
  const fixture = await createFixture()
  await mkdir(join(fixture.models, 'refs'), { recursive: true })
  await writeFile(join(fixture.models, 'refs/main'), 'previous')
  await writeFile(fixture.manifest, JSON.stringify({ files: [{
    path: 'snapshots/revision/model.bin', url: pathToFileURL(fixture.source).href, sha256: hash('wrong'),
  }], references: [{ path: 'refs/main', revision: 'revision' }] }))

  // Act & Assert
  await expect(runSetup(fixture)).rejects.toMatchObject({ code: 1 })
  expect(await readFile(join(fixture.models, 'refs/main'), 'utf8')).toBe('previous')
})

test('test_prepareModels_when_mount_is_verified_then_starts_without_writing_or_hashing_weights', async () => {
  // Arrange
  const fixture = await createMountedFixture()
  await rm(fixture.source)
  const before = await readdir(fixture.models)
  const marker = join(fixture.directory, 'started')

  // Act
  const result = await runMounted(fixture, marker)

  // Assert
  expect(await readFile(marker, 'utf8')).toBe('1')
  expect(await readdir(fixture.models)).toEqual(before)
  expect(modelTimings(result.stdout).map(entry => entry.stage)).toEqual(['model-check', 'models-ready'])
})

test.each([
  'missing mount', 'missing index', 'missing file', 'wrong size', 'wrong revision', 'wrong version', 'changed manifest',
])('test_prepareModels_when_mount_is_invalid_then_rejects_before_startup (%s)', async (reason) => {
  // Arrange
  const fixture = await createMountedFixture()
  const index = join(fixture.models, await indexName(fixture))
  const directory = await release(fixture)
  const marker = join(fixture.directory, 'started')
  switch (reason) {
    case 'missing mount': await rm(fixture.models, { recursive: true }); break
    case 'missing index': await rm(index); break
    case 'missing file': await rm(join(directory, 'weights/model.bin')); break
    case 'wrong size': await writeFile(join(directory, 'weights/model.bin'), 'truncated'); break
    case 'wrong revision': await writeFile(join(directory, 'refs/main'), 'previous'); break
    case 'wrong version': {
      const current = JSON.parse(await readFile(index, 'utf8'))
      await writeFile(index, JSON.stringify({ ...current, version: 'previous' }))
      break
    }
    case 'changed manifest': await writeFile(fixture.manifest, '{"files":[],"references":[]}'); break
  }

  // Act & Assert
  await expect(runMounted(fixture, marker)).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining('Model setup failed'),
  })
  await expect(readFile(marker)).rejects.toMatchObject({ code: 'ENOENT' })
})

test('test_deployModels_when_new_version_fails_then_previous_release_stays_usable', async () => {
  // Arrange
  const fixture = await createMountedFixture()
  const previous = await release(fixture)
  const manifest = JSON.parse(await readFile(fixture.manifest, 'utf8'))
  manifest.files[0].sha256 = hash('new')
  await writeFile(fixture.manifest, JSON.stringify(manifest))

  // Act & Assert
  await expect(deploy(fixture)).rejects.toMatchObject({ code: 1 })
  expect(await readFile(join(previous, 'weights/model.bin'), 'utf8')).toBe('model parameters')
  expect(await readdir(fixture.models)).not.toContain(await indexName(fixture))
})

test('test_deployModels_when_azure_upload_is_verified_then_publishes_index_once', async () => {
  // Arrange
  const fixture = await createFixture()
  await mock_azure(fixture)

  // Act
  await deploy(fixture, true)
  await deploy(fixture, true)

  // Assert
  const name = await indexName(fixture)
  const remote = join(fixture.directory, 'share')
  expect(await readFile(join(remote, name), 'utf8')).toBe(await readFile(join(fixture.models, name), 'utf8'))
  expect(await readFile(join(remote, 'calls'), 'utf8')).toBe('upload-batch\ndownload-batch\nupload\ndownload-batch\n')
})

test('test_deployModels_when_azure_contents_differ_then_withholds_index_until_retry', async () => {
  // Arrange
  const fixture = await createFixture()
  await mock_azure(fixture)
  const corrupt = join(fixture.directory, 'corrupt')
  await writeFile(corrupt, '')

  // Act & Assert
  await expect(deploy(fixture, true)).rejects.toMatchObject({ stderr: expect.stringContaining('SHA256 mismatch') })
  const remote = join(fixture.directory, 'share')
  expect(await readdir(remote)).not.toContain(await indexName(fixture))
  await rm(corrupt)
  await deploy(fixture, true)
  expect(await readdir(remote)).toContain(await indexName(fixture))
})

test('test_deployModels_when_azure_index_was_interrupted_then_repairs_after_verification', async () => {
  // Arrange
  const fixture = await createFixture()
  await mock_azure(fixture)
  await deploy(fixture, true)
  const name = await indexName(fixture)
  const remote = join(fixture.directory, 'share', name)
  await writeFile(remote, '{')

  // Act
  await deploy(fixture, true)

  // Assert
  expect(await readFile(remote, 'utf8')).toBe(await readFile(join(fixture.models, name), 'utf8'))
})

test('test_deployModels_when_directory_has_unlisted_files_then_does_not_upload_them', async () => {
  // Arrange
  const fixture = await createMountedFixture()
  await mock_azure(fixture)
  await writeFile(join(await release(fixture), 'private.txt'), 'private')

  // Act & Assert
  await expect(deploy(fixture, true)).rejects.toMatchObject({ stderr: expect.stringContaining('Unexpected file') })
  await expect(readFile(join(fixture.directory, 'share', 'calls'))).rejects.toMatchObject({ code: 'ENOENT' })
})

test('test_cacheWhisper_when_uncached_then_copies_only_verified_whisper_and_reuses_it_offline', async () => {
  // Arrange
  const { source, cache, prepare } = await createWhisperFixture()

  // Act
  const first = await prepare()
  await rm(source, { recursive: true })
  const next = await prepare()

  // Assert
  expect(modelTimings(first.stdout).map(entry => entry.stage)).toContain('model-verify')
  expect(modelTimings(next.stdout).map(entry => entry.stage)).toEqual(['models-ready'])
  expect(await readFile(join(cache, 'whisper/model.bin'), 'utf8')).toBe('weights')
  expect(await readFile(join(cache, 'whisper/refs/main'), 'utf8')).toBe('revision')
  expect(await readdir(cache)).not.toContain('other')
})

test('test_cacheWhisper_when_interrupted_then_discards_partial_files_before_retry', async () => {
  // Arrange
  const { cache, prepare } = await createWhisperFixture()
  const partial = join(cache, '.staging/whisper')
  await mkdir(partial, { recursive: true })
  await writeFile(join(partial, 'stale.bin'), 'partial')

  // Act
  await prepare()

  // Assert
  expect(await readdir(join(cache, 'whisper'))).toEqual(['model.bin', 'refs'])
  expect(await readFile(join(cache, 'whisper/model.bin'), 'utf8')).toBe('weights')
})

test.each(['missing file', 'wrong revision'])('test_cacheWhisper_when_cache_is_invalid_then_replaces_it (%s)', async (reason) => {
  // Arrange
  const { cache, prepare } = await createWhisperFixture()
  await prepare()
  if (reason === 'missing file') await rm(join(cache, 'whisper/model.bin'))
  else await writeFile(join(cache, 'whisper/refs/main'), 'previous')

  // Act
  await prepare()

  // Assert
  expect(await readFile(join(cache, 'whisper/model.bin'), 'utf8')).toBe('weights')
  expect(await readFile(join(cache, 'whisper/refs/main'), 'utf8')).toBe('revision')
})

test('test_cacheWhisper_when_copy_fails_verification_then_never_publishes_and_allows_retry', async () => {
  // Arrange
  const { source, cache, prepare } = await createWhisperFixture()
  const weights = join(source, 'whisper/model.bin')
  await writeFile(weights, 'changed')

  // Act & Assert
  await expect(prepare()).rejects.toMatchObject({ stderr: expect.stringContaining('SHA256 mismatch') })
  await expect(readFile(join(cache, 'whisper/model.bin'))).rejects.toMatchObject({ code: 'ENOENT' })
  await writeFile(weights, 'weights')
  await prepare()
  expect(await readFile(join(cache, 'whisper/model.bin'), 'utf8')).toBe('weights')
})

async function createWhisperFixture() {
  const { directory, models: source, manifest } = await createFixture()
  const cache = join(directory, 'cache')
  await mkdir(join(source, 'whisper/refs'), { recursive: true })
  await writeFile(join(source, 'whisper/model.bin'), 'weights')
  await writeFile(join(source, 'whisper/refs/main'), 'revision')
  await writeFile(join(source, 'other'), 'piano')
  await writeFile(manifest, JSON.stringify({
    files: [{ path: 'whisper/model.bin', sha256: hash('weights') }, { path: 'other', sha256: hash('piano') }],
    references: [{ path: 'whisper/refs/main', revision: 'revision' }],
  }))
  const prepare = () => execFileAsync('python3', [script, '--cache-whisper', source, cache, '--manifest', manifest])
  return { source, cache, prepare }
}

async function createMountedFixture(): Promise<Fixture> {
  const fixture = await createFixture()
  const manifest = JSON.parse(await readFile(fixture.manifest, 'utf8'))
  manifest.references = [{ path: 'refs/main', revision: 'revision' }]
  await writeFile(fixture.manifest, JSON.stringify(manifest))
  await deploy(fixture)
  return fixture
}

async function release(fixture: Fixture): Promise<string> {
  return join(fixture.models, hash(await readFile(fixture.manifest, 'utf8')))
}

async function indexName(fixture: Fixture): Promise<string> {
  return hash(await readFile(fixture.manifest, 'utf8')) + '.json'
}

function deploy(fixture: Fixture, azure = false): Promise<{ stdout: string, stderr: string }> {
  return execFileAsync('python3', [script, '--store', fixture.models, '--manifest', fixture.manifest,
    ...(azure ? ['--azure', 'testaccount', 'models'] : [])], {
    env: { ...process.env, PATH: fixture.directory + ':' + process.env.PATH },
  })
}

function runMounted(fixture: Fixture, marker: string): Promise<{ stdout: string, stderr: string }> {
  return execFileAsync('python3', [script, '--store', fixture.models, '--manifest', fixture.manifest,
    '--check', '--', 'python3', '-c',
    'import os, sys, pathlib; pathlib.Path(sys.argv[1]).write_text(os.environ["HF_HUB_OFFLINE"])', marker])
}

async function mock_azure(fixture: Fixture): Promise<void> {
  const path = join(fixture.directory, 'az')
  await writeFile(path, await readFile('tests/fixtures/mock_azure_files.py'))
  await chmod(path, 0o755)
}

type Fixture = { directory: string; source: string; manifest: string; models: string }

async function createFixture(): Promise<Fixture> {
  const directory = await mkdtemp(join(tmpdir(), 'prepare-models-test-'))
  temporaryDirectories.push(directory)
  const fixture = {
    directory, source: join(directory, 'source.bin'),
    manifest: join(directory, 'manifest.json'), models: join(directory, 'models'),
  }
  await writeFile(fixture.source, 'model parameters')
  await writeFile(fixture.manifest, JSON.stringify({ files: [{
    path: 'weights/model.bin', url: pathToFileURL(fixture.source).href, sha256: hash('model parameters'),
  }], references: [] }))
  return fixture
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function runSetup(fixture: Fixture): Promise<{ stdout: string, stderr: string }> {
  return execFileAsync('python3', [script, '--models-dir', fixture.models,
    '--manifest', fixture.manifest])
}
