import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  test: {
    include: ['src/services/__tests__/firebaseEmulator.test.ts'],
    testTimeout: 15000,
  },
});
