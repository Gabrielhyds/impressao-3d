import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    '**/dist/**',
    '**/.output/**',
    '**/.nuxt/**',
    '**/node_modules/**',
    '**/coverage/**',
    '.superpowers/**',
    '.local/**',
    // O Nuxt traz a própria configuração de lint (Task 8).
    'apps/web/**',
  ]),
  tseslint.configs.recommended,
]);
