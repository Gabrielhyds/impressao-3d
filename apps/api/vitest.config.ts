import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Testes unitários: rápidos, sem Postgres nem Redis.
export default defineConfig({
  resolve: {
    // Testes usam o código-fonte do pacote compartilhado, sem depender de um build dele.
    alias: {
      '@esteira/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
  },
});
