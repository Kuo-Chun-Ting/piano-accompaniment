import { defineConfig, devices } from '@playwright/test'
import { apiOrigin } from './shared/ui/apiOrigin'

const viewerOnly = Boolean(process.env.AUDIO_SCORE_VIEWER_PATH)
if (!viewerOnly && !process.env.STATIC_API_ORIGIN) throw new Error('Run E2E with npm run test:e2e')
const api = apiOrigin(process.env.STATIC_API_ORIGIN || 'https://api.invalid')
const baseURL = 'http://127.0.0.1:3500'

export default defineConfig({
  testDir: 'tests',
  testMatch: viewerOnly ? '**/e2e/audio-score-viewer.spec.ts' : ['**/e2e/*.spec.ts', '**/static/*.spec.ts'],
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    headless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
    trace: 'retain-on-failure',
    // Protect even pages created outside the shared request fixture.
    launchOptions: { args: [`--host-resolver-rules=MAP ${new URL(api).hostname} ~NOTFOUND`] },
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: viewerOnly ? undefined : {
    command: 'python3 -m http.server 3500 --bind 127.0.0.1 --directory .output/static/public',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
