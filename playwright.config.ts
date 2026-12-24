import { defineConfig, devices } from '@playwright/test'
import { apiOrigin } from './shared/ui/apiOrigin'

if (!process.env.STATIC_API_ORIGIN) throw new Error('Run E2E with npm run test:e2e')
const api = apiOrigin(process.env.STATIC_API_ORIGIN)
const baseURL = 'http://127.0.0.1:3500'
const disableWebGL = process.env.PLAYWRIGHT_WEBGL === 'off'
const graphicsArgs = process.platform === 'darwin' ? ['--use-angle=metal'] : []

export default defineConfig({
  testDir: 'tests',
  testMatch: ['**/e2e/*.spec.ts', '**/static/*.spec.ts'],
  testIgnore: disableWebGL ? ['**/studio-3d.spec.ts'] : [],
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    headless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
    trace: 'retain-on-failure',
    // Protect even pages created outside the shared request fixture.
    launchOptions: { args: [
      `--host-resolver-rules=MAP ${new URL(api).hostname} ~NOTFOUND`,
      ...(disableWebGL ? ['--disable-webgl'] : graphicsArgs),
    ] },
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'python3 tests/fixtures/serve-static.py',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
