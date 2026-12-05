<script setup lang="ts">
definePageMeta({ layout: 'app' });
useHead({ title: 'Configurações' });
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-2xl font-semibold">Configurações</h1>
    <UCard>
      <template #header>
        <h2 class="font-medium">Usuários</h2>
      </template>
      <p class="text-sm text-muted">Quem acessa o painel e com qual perfil. Em breve.</p>
    </UCard>
  </div>
</template>
