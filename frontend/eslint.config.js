import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'dev-dist/**',
      'playwright-report/**',
      'test-results/**',
      'public/**',
    ],
  },
  {
    ...jsxA11y.flatConfigs.recommended,
    files: ['src/**/*.tsx'],
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      'jsx-a11y/label-has-associated-control': [
        'error',
        {
          assert: 'either',
          depth: 4,
          controlComponents: ['DecimalInput', 'NumberInput', 'Select', 'DatePicker', 'Cell'],
        },
      ],
      // Deliberate here: a search or a dialog opened with a tap goes straight to its field.
      'jsx-a11y/no-autofocus': 'off',
      // Rows and backdrops that repeat, for the mouse, what a real button or Escape already does.
      'jsx-a11y/click-events-have-key-events': 'off',
      'jsx-a11y/no-static-element-interactions': 'off',
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
    },
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      react,
      'react-hooks': reactHooks,
    },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react/jsx-uses-react': 'error',
      'react/jsx-uses-vars': 'error',
      '@typescript-eslint/no-unused-vars': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      'prefer-const': 'warn',
      'no-undef': 'off',
      'no-empty': 'off',
      'no-alert': 'error',
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
  },
);
