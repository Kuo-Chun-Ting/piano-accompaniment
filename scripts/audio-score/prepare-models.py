import argparse
import fcntl
import hashlib
import json
import os
import shutil
import ssl
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TypedDict
from urllib.request import urlopen


class ModelFile(TypedDict):
    path: str
    url: str
    sha256: str


class CacheReference(TypedDict):
    path: str
    revision: str


class ModelManifest(TypedDict):
    files: list[ModelFile]
    references: list[CacheReference]


def main() -> None:
    args = parse_arguments()
    try:
        started = time.perf_counter()
        contents = args.manifest.read_bytes()
        manifest: ModelManifest = json.loads(contents)
        version = hashlib.sha256(contents).hexdigest()
        if args.cache_whisper:
            cache_whisper(*args.cache_whisper, manifest)
        elif args.check:
            check_mounted_models(args.store, version, manifest)
        else:
            deploy_models(args, version, manifest)
        log_timing('models-ready', started)
        print('Models ready.', flush=True)
    except (OSError, ValueError, RuntimeError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        sys.exit(f'Model setup failed: {error}')
    command = args.command[1:] if args.command[:1] == ['--'] else args.command
    if command:
        os.environ['HF_HUB_OFFLINE'] = '1'
        os.execvp(command[0], command)


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Deploy models or check a read-only model store.')
    destination = parser.add_mutually_exclusive_group(required=True)
    destination.add_argument('--store', type=Path, help='Versioned store for Docker and Azure Files')
    destination.add_argument('--models-dir', type=Path, help='Direct installation for a native Python runtime')
    destination.add_argument('--cache-whisper', type=Path, nargs=2, metavar=('SOURCE', 'CACHE'),
                             help='Cache Whisper from a mounted model release in a private container directory')
    parser.add_argument('--manifest', type=Path, default=Path(__file__).with_name('models.json'))
    parser.add_argument('--azure', nargs=2, metavar=('ACCOUNT', 'SHARE'))
    parser.add_argument('--check', action='store_true', help='Only check an existing version and start the service')
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if args.check and (not args.store or args.azure):
        parser.error('--check requires --store and cannot upload models')
    if args.azure and not args.store:
        parser.error('--azure requires --store')
    if args.command and not args.check:
        parser.error('Only --check can start a service')
    return args


def cache_whisper(source: Path, cache: Path, manifest: ModelManifest) -> None:
    whisper: ModelManifest = {
        'files': [asset for asset in manifest['files'] if asset['path'].startswith('whisper/')],
        'references': [ref for ref in manifest['references'] if ref['path'].startswith('whisper/')],
    }
    if not whisper['files'] or not whisper['references'] or source.resolve() == cache.resolve():
        raise ValueError('Invalid Whisper cache configuration')
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (cache / '.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if (cache / 'whisper').is_dir():
            if whisper_cache_ready(cache, whisper):
                return
            shutil.rmtree(cache / 'whisper')
        copy_whisper(source, cache, whisper)


def whisper_cache_ready(cache: Path, whisper: ModelManifest) -> bool:
    # Only a verified directory is published. The manifest is fixed for this container.
    if not all((cache / asset['path']).is_file() for asset in whisper['files']):
        return False
    try:
        check_references(cache, whisper)
    except (FileNotFoundError, ValueError):
        return False
    return True


def copy_whisper(source: Path, cache: Path, whisper: ModelManifest) -> None:
    # A cancelled worker is killed as a process group and may leave staging behind.
    staging = cache / '.staging'
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir()
    try:
        started = time.perf_counter()
        for entry in [*whisper['files'], *whisper['references']]:
            target = resolve_destination(staging, entry['path'])
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(resolve_destination(source, entry['path']), target)
        log_timing('whisper-copy', started)
        verify_release(staging, whisper)
        (staging / 'whisper').rename(cache / 'whisper')
    finally:
        shutil.rmtree(staging)


def deploy_models(args: argparse.Namespace, version: str, manifest: ModelManifest) -> None:
    store: Path = args.store or args.models_dir
    store.mkdir(parents=True, exist_ok=True)
    lock_name = '.deploy.lock' if args.store else '.setup.lock'
    with (store / lock_name).open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args.models_dir:
            prepare_models(store, manifest)
            return
        directory = resolve_destination(store, version)
        prepare_models(directory, manifest)
        index = store / f'{version}.json'
        sizes = {asset['path']: (directory / asset['path']).stat().st_size for asset in manifest['files']}
        temporary = index.with_suffix('.json.part')
        temporary.write_text(json.dumps({'version': version, 'sizes': sizes}))
        temporary.replace(index)
        if args.azure:
            publish_azure(directory, index, manifest, *args.azure)


def prepare_models(directory: Path, manifest: ModelManifest) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for asset in manifest['files']:
        ensure_file(directory, asset)
    for reference in manifest['references']:
        publish_reference(directory, reference)


def publish_azure(directory: Path, index: Path, manifest: ModelManifest, account: str, share: str) -> None:
    def az(operation: str, *args: str) -> str:
        command = ['az', 'storage', 'file', operation, '--account-name', account, '--only-show-errors']
        return subprocess.run([*command, *args], check=True, text=True, stdout=subprocess.PIPE).stdout.strip()

    expected = {directory / entry['path'] for entry in [*manifest['files'], *manifest['references']]}
    for path in directory.rglob('*'):
        if path.is_symlink() or (not path.is_dir() and path not in expected):
            raise ValueError(f'Unexpected file in model release: {path}')
    target = ['--share-name', share, '--path', index.name]
    exists = az('exists', *target, '--query', 'exists', '-o', 'tsv').lower()
    if exists not in ('true', 'false'):
        raise RuntimeError('Cannot determine Azure Files release status')
    quiet = ['--no-progress', '-o', 'none']
    if exists == 'false':
        az('upload-batch', '--source', str(directory), '--destination', share,
           '--destination-path', directory.name, *quiet)
    # Read the uploaded bytes back before making the version available to containers.
    with TemporaryDirectory() as destination:
        az('download-batch', '--source', share, '--destination', destination,
           '--pattern', f'{directory.name}*', *quiet)
        verify_release(Path(destination) / directory.name, manifest)
        remote_index = Path(destination) / index.name
        if remote_index.is_file() and remote_index.read_bytes() == index.read_bytes():
            return
    az('upload', *target, '--source', str(index), *quiet)


def verify_release(directory: Path, manifest: ModelManifest) -> None:
    for asset in manifest['files']:
        if not verify_file(directory / asset['path'], asset):
            raise ValueError(f"SHA256 mismatch: {asset['path']}")
    check_references(directory, manifest)


def check_mounted_models(store: Path, version: str, manifest: ModelManifest) -> None:
    started = time.perf_counter()
    directory = store / version
    index = json.loads((store / f'{version}.json').read_text())
    if index['version'] != version:
        raise ValueError('Mounted model version does not match the manifest')
    for asset in manifest['files']:
        path = resolve_destination(directory, asset['path'])
        if not path.is_file() or path.stat().st_size != index['sizes'][asset['path']]:
            raise ValueError(f"Missing or incorrectly sized model: {asset['path']}")
    check_references(directory, manifest)
    log_timing('model-check', started)


def check_references(directory: Path, manifest: ModelManifest) -> None:
    for reference in manifest['references']:
        path = resolve_destination(directory, reference['path'])
        if path.read_text() != reference['revision']:
            raise ValueError(f"Wrong model revision: {reference['path']}")


def ensure_file(directory: Path, asset: ModelFile) -> None:
    destination = resolve_destination(directory, asset['path'])
    if destination.is_file() and verify_file(destination, asset):
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.name + '.part')
    # A killed download may leave a partial file. Never resume or load it blindly.
    temporary.unlink(missing_ok=True)
    print(f"Downloading {asset['path']}...", flush=True)
    try:
        started = time.perf_counter()
        download_file(asset['url'], temporary)
        log_timing('model-download', started, asset['path'])
        if not verify_file(temporary, asset):
            raise ValueError(f"SHA256 mismatch: {asset['path']}")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def download_file(url: str, destination: Path) -> None:
    for attempt in range(3):
        try:
            stream_download(url, destination)
            return
        except (OSError, TimeoutError) as error:
            if attempt == 2:
                raise RuntimeError(f'Download failed: {url}: {error}') from error
            print(f'Download interrupted; retrying ({attempt + 1}/2).', flush=True)
            time.sleep(1)


def stream_download(url: str, destination: Path) -> None:
    context = ssl.create_default_context()
    with urlopen(url, timeout=60, context=context) as response, destination.open('wb') as output:
        downloaded = 0
        next_report = 64 * 1024 * 1024
        while chunk := response.read(1024 * 1024):
            output.write(chunk)
            downloaded += len(chunk)
            if downloaded >= next_report:
                print(f'  {downloaded // (1024 * 1024)} MB downloaded', flush=True)
                next_report += 64 * 1024 * 1024


def verify_file(path: Path, asset: ModelFile) -> bool:
    started = time.perf_counter()
    with path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    log_timing('model-verify', started, asset['path'])
    return digest == asset['sha256']


def log_timing(stage: str, started: float, file: str | None = None) -> None:
    record = {'stage': stage, 'durationSeconds': round(time.perf_counter() - started, 6)}
    if file is not None:
        record['file'] = file
    print(json.dumps(record), flush=True)


def resolve_destination(directory: Path, relative_path: str) -> Path:
    destination = directory / relative_path
    if not destination.resolve().is_relative_to(directory.resolve()):
        raise ValueError(f'Path is outside model directory: {relative_path}')
    return destination


def publish_reference(directory: Path, reference: CacheReference) -> None:
    # Hugging Face resolves the packages' default "main" to our verified snapshot.
    destination = resolve_destination(directory, reference['path'])
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.name + '.part')
    temporary.write_text(reference['revision'])
    temporary.replace(destination)


if __name__ == '__main__':
    main()
