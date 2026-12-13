import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: { include: ['src/**/*.ts'], exclude: ['src/server/index.ts', '**/types.ts'] },
  },
})
