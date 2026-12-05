<script setup lang="ts">
import type { DropdownMenuItem, NavigationMenuItem } from '@nuxt/ui';

const {
  public: { businessName },
} = useRuntimeConfig();
const { user, logout } = useAuth();

// Só ADMIN gerencia usuários (a API recusa os demais com 403), então o atalho só aparece para ele.
const items = computed<NavigationMenuItem[]>(() => [
  { label: 'Início', icon: 'i-lucide-house', to: '/app' },
  {
    label: 'Configurações',
    icon: 'i-lucide-settings',
    to: '/app/configuracoes',
    defaultOpen: true,
    children:
      user.value?.role === 'ADMIN'
        ? [{ label: 'Usuários', icon: 'i-lucide-users', to: '/app/configuracoes/usuarios' }]
        : [],
  },
]);

async function sair(): Promise<void> {
  await logout();
  await navigateTo('/app/login');
}

const userMenu: DropdownMenuItem[][] = [
  [{ label: 'Sair', icon: 'i-lucide-log-out', onSelect: () => void sair() }],
];
</script>

<template>
  <div class="min-h-screen flex bg-default text-default">
    <aside class="w-60 shrink-0 border-r border-default flex flex-col">
      <div class="h-14 px-4 flex items-center border-b border-default">
        <NuxtLink to="/app" class="font-semibold truncate">{{ businessName }}</NuxtLink>
      </div>
      <nav class="flex-1 p-2">
        <UNavigationMenu :items="items" orientation="vertical" />
      </nav>
      <div class="p-2 border-t border-default">
        <UDropdownMenu :items="userMenu" :content="{ align: 'start' }">
          <UButton
            :label="user?.name ?? 'Usuário'"
            icon="i-lucide-circle-user"
            color="neutral"
            variant="ghost"
            block
            class="justify-start"
          />
        </UDropdownMenu>
      </div>
    </aside>
    <main class="flex-1 min-w-0 p-6">
      <slot />
    </main>
  </div>
</template>
