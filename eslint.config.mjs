import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['test/fixtures/**', 'examples/**', '.sc-legacy/**'],
  },
  js.configs.recommended,
  {
    files: ['lib/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    // Injected into the browser under test, not run in Node
    files: ['lib/js-testing-reporter-adapter/**/*.js'],
    languageOptions: {
      ecmaVersion: 5,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        JSTestingReporterSL: 'writable',
        global_test_results: 'readonly',
        QUnit: 'readonly',
        mocha: 'readonly',
        jasmine: 'readonly',
      },
    },
    rules: {
      'no-var': 'off',
      'prefer-const': 'off',
    },
  },
  {
    files: ['test/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.node, ...globals.mocha },
    },
  },
  {
    rules: {
      curly: 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
];
