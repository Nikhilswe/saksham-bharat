import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      // Contracts are pure and shared by app and backend: hold them to a high bar.
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
  },
});
