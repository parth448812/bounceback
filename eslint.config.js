import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TRIG = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh'];

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'dist-tv/',
      'dist-e2e/',
      'coverage/',
      'playwright-report/',
      'test-results/',
      'reports/',
      '.stryker-tmp/',
      'ios/',
      'android/',
      'node_modules/',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['tools/**', 'e2e/**', '*.config.ts'],
    languageOptions: { globals: globals.node },
  },
  // Core purity (CLAUDE.md #3, Tech Spec §1). Tests may use trig (Test Plan §3).
  {
    files: ['src/core/**/*.ts'],
    ignores: ['src/core/**/*.test.ts', 'src/core/**/*.bench.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'DET-01: use the seeded RNG.' },
        { object: 'performance', property: 'now', message: 'DET-05: time advances via tick().' },
        ...TRIG.map((property) => ({
          object: 'Math',
          property,
          message: 'DET-02: no trig in core; use precomputed literals.',
        })),
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'DET-01/05: no wall-clock time in core.' },
        { name: 'crypto', message: 'DET-01: use the seeded RNG.' },
        { name: 'window', message: 'Core must not touch the DOM.' },
        { name: 'document', message: 'Core must not touch the DOM.' },
        { name: 'performance', message: 'DET-05: time advances via tick().' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['pixi.js', 'pixi.js/*', 'preact', 'preact/*', '@preact/*', '@capacitor/*'] },
            {
              group: ['**/platform/**', '**/meta/**', '**/app/**', '**/input/**', '**/render/**'],
              message: 'Core imports core only (Architecture §2).',
            },
          ],
        },
      ],
    },
  },
  // Raw input events only in src/input/devices (ADR 0008).
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: ['src/input/devices/**', 'src/**/*.test.ts', 'src/**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='addEventListener'][arguments.0.value=/^(pointer|touch|mouse|key|gamepad|wheel|click)/]",
          message: 'Read raw input only in src/input/devices; use intents (ADR 0008).',
        },
      ],
    },
  },
  prettier,
);
