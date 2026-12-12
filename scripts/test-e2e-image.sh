#!/usr/bin/env bash
# Runs the Playwright E2E tests against the production image.
#   npm run test:e2e:image                         build a local image, then test it
#   npm run test:e2e:image -- --image <name>       test an image that is already built
# Any other arguments go to Playwright, e.g. a spec path or -g <title>.
# The container skips model download (prepare-models.py): E2E stubs transcription and AI.
set -euo pipefail

image=""
args=()
while (($#)); do
  case "$1" in
    --image) image="${2:?--image needs a name}"; shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done

port=3400

if [[ -z "$image" ]]; then
  image="piano-accompaniment:e2e"
  docker build --tag "$image" .
fi

# Only the container this run created, by its ID, is ever removed.
container=""
cleanup() { if [[ -n "$container" ]]; then docker rm --force "$container" > /dev/null 2>&1 || true; fi; }
trap cleanup EXIT
trap 'exit 130' INT TERM

container=$(docker create --publish "127.0.0.1:$port:3200" \
  --entrypoint node "$image" .output/server/index.mjs)
docker start "$container" > /dev/null

url="http://127.0.0.1:$port"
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

PLAYWRIGHT_BASE_URL="$url" npx playwright test ${args[@]+"${args[@]}"}
