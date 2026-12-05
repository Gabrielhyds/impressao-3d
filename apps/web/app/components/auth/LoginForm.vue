<script setup lang="ts">
import { type LoginInput, LoginSchema } from '@esteira/shared';
import type { FormSubmitEvent } from '@nuxt/ui';

defineProps<{
  /** Mensagem vinda da API (senha errada, muitas tentativas...), mostrada acima do botão. */
  error?: string;
  loading?: boolean;
}>();
const emit = defineEmits<{ submit: [input: LoginInput] }>();

const state = reactive({ email: '', password: '' });

function onSubmit(event: FormSubmitEvent<LoginInput>): void {
  // `event.data` já passou pelo schema: e-mail sem espaços e em minúsculas.
  emit('submit', event.data);
}
</script>

<template>
  <UForm :schema="LoginSchema" :state="state" class="space-y-4" @submit="onSubmit">
    <UFormField label="E-mail" name="email">
      <UInput
        v-model="state.email"
        name="email"
        type="text"
        inputmode="email"
        autocomplete="username"
        class="w-full"
      />
    </UFormField>
    <UFormField label="Senha" name="password">
      <UInput
        v-model="state.password"
        name="password"
        type="password"
        autocomplete="current-password"
        class="w-full"
      />
    </UFormField>
    <UAlert v-if="error" color="error" variant="soft" :title="error" />
    <UButton type="submit" block :loading="loading">Entrar</UButton>
  </UForm>
</template>
