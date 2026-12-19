import { defineVitestConfig } from '@nuxt/test-utils/config'

export default defineVitestConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/fixtures/i18n.ts'],
    include: ['tests/unit/**/*.test.ts', 'tests/component/**/*.test.ts'],
  },
})
