export default defineNuxtConfig({
  compatibilityDate: '2026-12-05',
  modules: ['@nuxt/ui', '@nuxt/eslint', '@nuxt/test-utils/module'],
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'pt-BR' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },
  // O painel é uma SPA (só roda no navegador); a vitrine, em `/`, é renderizada no servidor.
  routeRules: {
    '/app/**': { ssr: false },
  },
  nitro: {
    // Em desenvolvimento, o Nuxt (porta 3000) repassa a API (porta 3001) no mesmo domínio,
    // para o cookie de sessão funcionar. Só /api/v1: /api/_nuxt_icon é do próprio Nuxt.
    devProxy: {
      '/api/v1': { target: 'http://localhost:3001/api/v1', changeOrigin: false },
    },
  },
  runtimeConfig: {
    public: {
      // Sobrescrito por NUXT_PUBLIC_BUSINESS_NAME.
      businessName: 'Esteira 3D',
    },
  },
  ui: {
    // Sem fontes do Google: nada é baixado de terceiros, nem no build nem no navegador do cliente.
    fonts: false,
  },
  icon: {
    serverBundle: { collections: ['lucide'] },
    // Os ícones usados pelo app vão no bundle do cliente: o painel não depende de /api/_nuxt_icon.
    clientBundle: { scan: true },
  },
});
