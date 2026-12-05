import { fileURLToPath } from 'node:url';
import { defineVitestConfig } from '@nuxt/test-utils/config';

export default defineVitestConfig({
  resolve: {
    // Testes usam o código-fonte do pacote compartilhado, sem depender de um build dele.
    alias: {
      '@esteira/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    // Padrão: ambiente Nuxt (componentes). Specs de utilitários puros marcam `@vitest-environment node`.
    environment: 'nuxt',
    include: ['app/**/*.spec.ts'],
    environmentOptions: {
      nuxt: { domEnvironment: 'happy-dom' },
    },
  },
});
