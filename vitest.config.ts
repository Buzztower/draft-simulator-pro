import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      include: ['src/lib/engine/**/*.ts'],
      exclude: ['src/lib/engine/testDraft.ts', '**/*.test.ts'],
      thresholds: { 100: true },
    },
  },
});
