import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3300'
const isHeadless = process.env.PLAYWRIGHT_HEADLESS !== 'false'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    headless: isHeadless,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: 'npx nuxt dev --port 3300 --no-fork',
        url: 'http://localhost:3300',
        env: {
          NUXT_BUILD_DIR: '.nuxt-e2e',
          NUXT_DEVTOOLS_ENABLED: 'false',
        },
        reuseExistingServer: false,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe',
      },
})
