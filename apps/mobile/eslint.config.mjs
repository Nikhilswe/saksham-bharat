// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import boundaries from 'eslint-plugin-boundaries';
import i18next from 'eslint-plugin-i18next';
import importX from 'eslint-plugin-import-x';
import jest from 'eslint-plugin-jest';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactNative from 'eslint-plugin-react-native';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Layer graph from ADR 0004. A layer may only import from the layers listed.
 * Features may not import other features (same-type imports are disallowed).
 */
const LAYERS = [
  { type: 'app', pattern: 'src/app' },
  { type: 'domain', pattern: 'src/domain' },
  { type: 'data', pattern: 'src/data' },
  { type: 'feature', pattern: 'src/features/*', capture: ['feature'] },
  { type: 'ui', pattern: 'src/ui' },
  { type: 'lib', pattern: 'src/lib' },
];

/** Policy: elements of type `from` may import elements of the given types. */
const layer = (from, to) => ({
  from: { element: { type: from } },
  allow: { to: { element: { types: to } } },
});

export default tseslint.config(
  {
    ignores: [
      'web/dist/**',
      'android/',
      'ios/',
      'coverage/',
      'node_modules/',
      '.bundle/',
      // Tooling config files (CommonJS), linted by Prettier only.
      '*.js',
      'web/*.js',
      '.*.js',
    ],
  },
  js.configs.recommended,
  ...[
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
  ].map(config => ({ ...config, files: ['**/*.{ts,tsx}'] })),
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.es2024 },
    },
    settings: {
      react: { version: 'detect' },
      'import-x/resolver-next': [
        createTypeScriptImportResolver({ project: './tsconfig.json' }),
      ],
      // eslint-plugin-boundaries reads the legacy resolver key.
      'import/resolver': { typescript: { project: './tsconfig.json' } },
      'boundaries/elements': LAYERS,
      'boundaries/include': ['src/**/*'],
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-native': reactNative,
      'import-x': importX,
      boundaries,
    },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      ...reactHooks.configs.recommended.rules,

      // Async correctness
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true },
      ],

      // React Native
      'react-native/no-inline-styles': 'error',
      'react-native/no-color-literals': 'error',
      'react-native/no-unused-styles': 'error',
      'react-native/no-single-element-style-arrays': 'error',

      // Imports
      'import-x/no-cycle': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
            'type',
          ],
          pathGroups: [
            { pattern: '@{app,domain,data,features,ui,lib}/**', group: 'internal' },
          ],
          pathGroupsExcludedImportTypes: ['type'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      // Features expose only their index.ts.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@features/*/*'],
              message:
                "Import a feature only through its public API ('@features/<name>').",
            },
          ],
        },
      ],

      // Architecture boundaries (ADR 0004). The last matching policy decides.
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          checkAllOrigins: true,
          policies: [
            { allow: { to: { module: { origin: ['external', 'core'] } } } },
            layer('app', ['app', 'domain', 'data', 'feature', 'ui', 'lib']),
            layer('lib', ['domain']),
            layer('ui', ['lib']),
            layer('data', ['domain', 'lib']),
            layer('feature', ['domain', 'ui', 'lib']),
            {
              from: { element: { type: 'domain' } },
              disallow: {
                to: {
                  module: {
                    origin: 'external',
                    source: ['react', 'react-native', 'react-native-*', '@react-native*'],
                  },
                },
              },
              message: 'domain/ must stay platform-free (ADR 0004).',
            },
          ],
        },
      ],
    },
  },
  // No hard-coded user-facing copy in UI code (ADR 0007).
  {
    files: ['src/features/**/*.tsx', 'src/ui/**/*.tsx', 'src/app/**/*.tsx'],
    ignores: ['**/*.test.tsx', 'src/ui/gallery/**'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          // Only attributes a user can see or hear; testID, style keys etc. are not copy.
          'jsx-attributes': {
            include: [
              'accessibilityLabel',
              'accessibilityHint',
              'aria-label',
              'placeholder',
              'title',
              'label',
            ],
          },
        },
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'jest.setup.ts'],
    ...jest.configs['flat/recommended'],
    rules: {
      ...jest.configs['flat/recommended'].rules,
      '@typescript-eslint/no-unsafe-assignment': 'off',
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
