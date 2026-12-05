<script setup lang="ts">
definePageMeta({ layout: 'app' });
useHead({ title: 'Configurações' });
const { user } = useAuth();
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-2xl font-semibold">Configurações</h1>
    <UCard>
      <template #header>
        <h2 class="font-medium">Usuários</h2>
      </template>
      <p class="text-sm text-muted">Quem acessa o painel e com qual perfil.</p>
      <template #footer>
        <UButton v-if="user?.role === 'ADMIN'" to="/app/configuracoes/usuarios" variant="soft">
          Gerenciar usuários
        </UButton>
        <p v-else class="text-sm text-muted">Só administradores gerenciam usuários.</p>
      </template>
    </UCard>
  </div>
</template>
