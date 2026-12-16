import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:3500'

export default defineConfig({
  testDir: '..',
  testMatch: ['**/static/*.spec.ts', '**/e2e/score-examples.spec.ts'],
  outputDir: '../../test-results/static',
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: {
    command: 'python3 -m http.server 3500 --bind 127.0.0.1 --directory ../../.output/static/public',
    url: baseURL,
  },
})
