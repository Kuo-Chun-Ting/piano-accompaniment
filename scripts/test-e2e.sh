#!/usr/bin/env bash
# Test the static frontend against the production API image.
#   npm run test:e2e                         build a local image, then test it
#   npm run test:e2e -- --image <name>       test an image that is already built
# Any other arguments go to Playwright, e.g. a spec path or -g <title>.
# The real entrypoint checks read-only fixtures. Only inference tools are replaced.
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

export STATIC_API_ORIGIN="${STATIC_API_ORIGIN:-https://api.invalid}"
NUXT_BUILD_DIR=.nuxt/static npx nuxt generate
site=.output/static/public
test -s "$site/index.html"
size=$(du -sk "$site" | cut -f1)
echo "Static site: $size KiB"
if (( size > 250 * 1024 )); then
  echo "Static site exceeds the 250 MiB project limit." >&2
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
node --input-type=module - "$sandbox/models" <<'NODE'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const store = process.argv[2]
const contents = readFileSync('scripts/audio-score/models.json')
const version = createHash('sha256').update(contents).digest('hex')
const { files, references } = JSON.parse(contents)
for (const { path, revision } of [...files, ...references]) {
  const destination = join(store, version, path)
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, revision ?? '')
}
const sizes = Object.fromEntries(files.map(({ path }) => [path, 0]))
writeFileSync(join(store, version + '.json'), JSON.stringify({ version, sizes }))
NODE

stub="$PWD/tests/fixtures/inference.py"
container=$(docker create --publish "127.0.0.1:3400:3200" \
  -v "$sandbox/models:/runtime/model-store:ro" \
  -v "$E2E_CONTROL_DIR:/e2e:ro" \
  -v "$stub:/runtime/venv/bin/bs-roformer-infer:ro" \
  -v "$stub:/runtime/venv/bin/transkun:ro" \
  -v "$stub:/runtime/venv/bin/all-in-one-infer:ro" \
  -v "$stub:/app/scripts/audio-score/transcribe-lyrics.py:ro" \
  "$image")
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
