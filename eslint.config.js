import { defineConfig } from 'eslint/config';
import astro from 'eslint-plugin-astro';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      'dist/',
      '.astro/',
      '.wrangler/',
      'node_modules/',
      'worker-configuration.d.ts',
      'scripts/pipeline/',
      'test-results/',
      'playwright-report/',
      'screenshots/',
      'coverage/',
    ],
  },
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // The simulation engine must stay deterministic and free of I/O.
    files: ['src/lib/engine/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG instead.' },
        { object: 'Date', property: 'now', message: 'Pass time in as an argument.' },
      ],
      'no-restricted-globals': ['error', 'fetch', 'window', 'document'],
    },
  },
);
