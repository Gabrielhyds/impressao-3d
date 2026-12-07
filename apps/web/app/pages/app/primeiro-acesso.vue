<script setup lang="ts">
import type { SetupInput } from '@esteira/shared';

definePageMeta({ layout: 'default' });
useHead({ title: 'Primeiro acesso' });

const {
  public: { businessName },
} = useRuntimeConfig();
const auth = useAuth();
const error = ref<string>();
const loading = ref(false);
// Depois de um 409 (alguém criou antes), só resta entrar pelo login.
const alreadyCreated = computed(
  () => error.value !== undefined && auth.setupNeeded.value === false,
);

async function onSubmit(input: SetupInput): Promise<void> {
  error.value = undefined;
  loading.value = true;
  try {
    await auth.setup(input);
    await navigateTo('/app');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível criar a conta';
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
        <p class="text-sm text-muted">Primeiro acesso</p>
      </template>
      <p class="text-sm mb-4">
        Crie a conta de administrador com o código mostrado no final da instalação. Esta tela só
        aparece enquanto o sistema não tem nenhum usuário.
      </p>
      <AuthSetupForm
        :error="error"
        :loading="loading"
        :code-required="auth.setupCodeRequired.value"
        @submit="onSubmit"
      />
      <template v-if="alreadyCreated" #footer>
        <UButton to="/app/login" variant="link" class="px-0">Ir para o login</UButton>
      </template>
    </UCard>
  </div>
</template>
