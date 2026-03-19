import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: '.',
    include: ['tests/**/*.test.ts'],
    passWithNoTests: true,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
