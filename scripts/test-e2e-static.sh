#!/usr/bin/env bash
# Build once, test that exact directory, then let the deploy job publish it.
set -euo pipefail

: "${STATIC_API_ORIGIN:?Set STATIC_API_ORIGIN to the HTTPS origin of the Container App}"
NUXT_BUILD_DIR=.nuxt/static npx nuxt generate

site=.output/static/public
test -s "$site/index.html"
size=$(du -sk "$site" | cut -f1)
echo "Static site: $size KiB"
if (( size > 250 * 1024 )); then
  echo "Static site exceeds the Free plan limit." >&2
  exit 1
fi

npx playwright test --config tests/static/playwright.config.ts
