import { defineConfig } from '@playwright/test';

// Smoke local: a API (porta 3001) e o Nuxt (porta 3000) sobem à mão antes de `pnpm --filter web e2e`.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // O servidor de desenvolvimento compila cada página na primeira visita; frio, o primeiro
  // redirecionamento leva uns 6 s. A folga cobre isso e máquinas de CI mais lentas.
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    locale: 'pt-BR',
  },
});
