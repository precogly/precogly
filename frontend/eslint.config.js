import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import i18next from 'eslint-plugin-i18next'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      'react-refresh/only-export-components': [
        'error',
        {
          allowConstantExport: true,
          allowCompoundComponents: true,
          // Wrap a node or edge component with a threat badge (GuestNodeWrapper)
          extraHOCs: ['withThreatBadge', 'withEdgeThreatBadge'],
        },
      ],
    },
  },
  {
    // Text a person reads goes through t(), see CODING_STANDARDS.md. A warning only,
    // because most screens still have theirs inline.
    files: ['src/**/*.tsx'],
    ignores: ['src/components/ui/**', '**/__tests__/**'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'warn',
        {
          mode: 'jsx-only',
          'jsx-attributes': {
            include: ['^(title|label|alt|placeholder|description|aria-label|aria-description)$'],
          },
        },
      ],
    },
  },
  {
    // shadcn/ui components export their cva variants next to the component
    files: ['src/components/ui/**/*.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
