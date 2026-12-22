/** Lint rules. Prettier handles formatting. */

import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // Keep this in step with .prettierignore.
    ignores: [
      '**/dist/**',
      '**/dist-types/**',
      'node_modules/**',
      '.claude/**',
      'engines/**',
      'apps/play/public/**',
      'apps/play/dev-dist/**',
      'supabase/.temp/**',
      '**/*.min.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    plugins: {
      'simple-import-sort': simpleImportSort,
    },
    rules: {
      // Node first, then packages, then ours, then nearby files.
      'simple-import-sort/imports': [
        'error',
        {
          groups: [['^node:'], ['^@?\\w'], ['^@trainer/'], ['^\\.']],
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      // Start a name with _ when it's unused on purpose.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ExportDefaultDeclaration',
          message: 'Use a named export.',
        },
        {
          selector: 'TSEnumDeclaration',
          message: 'Use a union type instead of an enum.',
        },
      ],
      // TypeScript already checks this.
      'no-undef': 'off',
    },
  },
  {
    // The site, which runs in a browser.
    files: ['apps/play/**/*.{ts,tsx}', 'packages/**/*.ts'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      // The plugin's newer rules flag things we do on purpose.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-console': 'error',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', '**/test/**'],
    rules: {
      'no-console': 'off',
    },
  },
  {
    // Things that run on a computer, where printing is fine.
    files: ['generator/**', 'scripts/**', '**/*.mjs', '**/*.config.{js,ts}'],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    // These tools need a default export.
    files: [
      'apps/play/src/stories/**',
      'apps/play/.storybook/**',
      '**/vite.config.ts',
      '**/vitest.config.ts',
      'eslint.config.js',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message: 'Use a union type instead of an enum.',
        },
      ],
    },
  },
);
