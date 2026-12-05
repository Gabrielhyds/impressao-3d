import { defineConfig } from 'vitest/config';

// Testes de ponta a ponta: sobem a aplicação inteira e, a partir da Task 4,
// falam com Postgres e Redis reais. Um arquivo por vez para não disputarem o banco.
export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
