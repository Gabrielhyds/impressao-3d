<script setup lang="ts">
import type { LoginInput } from '@esteira/shared';

definePageMeta({ layout: 'default' });
useHead({ title: 'Entrar' });

const {
  public: { businessName },
} = useRuntimeConfig();
const auth = useAuth();
const route = useRoute();
const error = ref<string>();
const loading = ref(false);

async function onSubmit(input: LoginInput): Promise<void> {
  error.value = undefined;
  loading.value = true;
  try {
    await auth.login(input);
    // Nunca o valor bruto de ?redirect=: só um caminho dentro do painel.
    await navigateTo(safeRedirectTarget(route.query.redirect));
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível entrar';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center p-4">
    <UCard class="w-full max-w-sm">
      <template #header>
        <h1 class="text-xl font-semibold">{{ businessName }}</h1>
        <p class="text-sm text-muted">Entrar no painel</p>
      </template>
      <AuthLoginForm :error="error" :loading="loading" @submit="onSubmit" />
    </UCard>
  </div>
</template>
