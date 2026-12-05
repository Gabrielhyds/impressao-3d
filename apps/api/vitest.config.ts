import { defineConfig } from 'vitest/config';

// Testes unitários: rápidos, sem Postgres nem Redis.
export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
  },
});
