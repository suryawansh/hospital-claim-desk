import { defineConfig } from 'vitest/config';

// The state machine guards money and compliance rules, so the spec
// demands full branch coverage. CI fails if any branch is untested.
export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/index.ts'],
      thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
    },
  },
});
