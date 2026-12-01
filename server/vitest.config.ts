import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],   // 'lcov' genera coverage/lcov.info
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],     // ajusta a tu carpeta de código
      exclude: ['src/**/*.test.ts', 'src/scripts/**'],
    },
  },
});