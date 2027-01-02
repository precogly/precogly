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
    // Text a person reads goes through t(), see CODING_STANDARDS.md.
    files: ['src/**/*.tsx'],
    ignores: ['src/components/ui/**', '**/__tests__/**'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          words: {
            // Not words in any language
            exclude: [
              /^\P{L}+$/u, // no letters: numbers, symbols, emoji
              '[A-Z_-]+',
              /^[⌘⇧]+[A-Z]$/,
              /^https?:\/\/\S*$/,
              '2D|3D|2d|3d',
              'jira-acme',
              // Tailwind classes
              /^(cursor-pointer|text-muted-foreground|h-4 w-4)\b.*$/,
            ],
          },
          // Helpers whose first argument is the name of a field or a choice
          callees: {
            exclude: ['i18n(ext)?', 't', 'cn', 'includes', 'startsWith', 'endsWith', 'booleanField', 'ttlField', 'kindSelect', 'option'],
          },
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
