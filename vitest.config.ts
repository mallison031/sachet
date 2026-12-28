import { defineConfig } from 'vitest/config'

// One test pays for 200 pieces in a row. The usual 5 seconds is too short for that on a slow or busy computer.
const TIME_LIMIT_MS = 60_000

export default defineConfig({
  test: {
    include: ['scripts/**/*.test.ts', 'packages/**/*.test.ts', 'apps/**/*.test.ts'],
    testTimeout: TIME_LIMIT_MS,
    hookTimeout: TIME_LIMIT_MS,
  },
})
