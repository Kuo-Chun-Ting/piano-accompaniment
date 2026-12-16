#!/usr/bin/env bash
# Test the static frontend against the production API image.
#   npm run test:e2e                         build a local image, then test it
#   npm run test:e2e -- --image <name>       test an image that is already built
# Any other arguments go to Playwright, e.g. a spec path or -g <title>.
# The container skips model download (prepare-models.py): only the inference tools are replaced.
set -euo pipefail

image=""
args=()
while (($#)); do
  case "$1" in
    --image) image="${2:?--image needs a name}"; shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done

if [[ -z "$image" ]]; then
  image="piano-accompaniment:e2e"
  docker build --tag "$image" .
fi

unset AUDIO_SCORE_VIEWER_PATH
export STATIC_API_ORIGIN="${STATIC_API_ORIGIN:-https://api.invalid}"
NUXT_BUILD_DIR=.nuxt/static npx nuxt generate
site=.output/static/public
test -s "$site/index.html"
size=$(du -sk "$site" | cut -f1)
echo "Static site: $size KiB"
if (( size > 250 * 1024 )); then
  echo "Static site exceeds the Free plan limit." >&2
  exit 1
fi

sandbox=$(mktemp -d "$PWD/.output/e2e.XXXXXX")
container=""
cleanup() {
  local status=$?
  if [[ -n "$container" ]]; then
    if (( status != 0 )); then docker logs "$container" >&2 || true; fi
    docker rm --force "$container" > /dev/null 2>&1 || true
  fi
  rm -rf "$sandbox"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# Satisfy the CLI's artifact checks without downloading weights or changing the image.
export E2E_CONTROL_DIR="$sandbox/control"
mkdir "$E2E_CONTROL_DIR"
chmod 755 "$sandbox" "$E2E_CONTROL_DIR"
node --import tsx --input-type=module - "$sandbox/models" <<'NODE'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { getRequiredModelArtifacts } from './shared/audio-transcription/runtime.ts'
for (const { path, kind } of getRequiredModelArtifacts(process.argv[2])) {
  mkdirSync(kind === 'file' ? dirname(path) : path, { recursive: true })
  if (kind === 'file') writeFileSync(path, '')
}
NODE

stub="$PWD/tests/fixtures/inference.py"
container=$(docker create --publish "127.0.0.1:3400:3200" \
  -v "$sandbox/models:/runtime/models:ro" \
  -v "$E2E_CONTROL_DIR:/e2e:ro" \
  -v "$stub:/runtime/venv/bin/bs-roformer-infer:ro" \
  -v "$stub:/runtime/venv/bin/transkun:ro" \
  -v "$stub:/runtime/venv/bin/all-in-one-infer:ro" \
  -v "$stub:/app/scripts/audio-score/transcribe-lyrics.py:ro" \
  --entrypoint node "$image" .output/server/index.mjs)
docker start "$container" > /dev/null

url="http://127.0.0.1:3400"
deadline=$((SECONDS + 60))
until curl --silent --fail --max-time 5 --output /dev/null "$url"; do
  if [[ "$(docker inspect --format '{{.State.Running}}' "$container")" != true ]]; then
    docker logs "$container"
    echo "The container stopped before the site was ready." >&2
    exit 1
  fi
  if ((SECONDS >= deadline)); then
    docker logs "$container"
    echo "The site did not respond at $url within 60 seconds." >&2
    exit 1
  fi
  sleep 1
done

npx playwright test ${args[@]+"${args[@]}"}
