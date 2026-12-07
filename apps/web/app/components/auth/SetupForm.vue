<script setup lang="ts">
import { type SetupInput, SetupSchema } from '@esteira/shared';
import type { FormSubmitEvent } from '@nuxt/ui';

defineProps<{
  /** Mensagem vinda da API (já criado, muitas tentativas...), mostrada acima do botão. */
  error?: string;
  loading?: boolean;
  /** A API exige o código de primeiro acesso (sempre, no Docker; nunca, em desenvolvimento). */
  codeRequired?: boolean;
}>();
const emit = defineEmits<{ submit: [input: SetupInput] }>();

// `code` só existe depois que a pessoa digita: sem o campo, o envio continua sem a chave.
const state = reactive<{ name: string; email: string; password: string; code?: string }>({
  name: '',
  email: '',
  password: '',
});

function onSubmit(event: FormSubmitEvent<SetupInput>): void {
  // `event.data` já passou pelo schema: e-mail sem espaços e em minúsculas.
  emit('submit', event.data);
}
</script>

<template>
  <UForm :schema="SetupSchema" :state="state" class="space-y-4" @submit="onSubmit">
    <UFormField label="Nome" name="name">
      <UInput v-model="state.name" name="name" type="text" autocomplete="name" class="w-full" />
    </UFormField>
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
        autocomplete="new-password"
        class="w-full"
      />
    </UFormField>
    <UFormField
      v-if="codeRequired"
      label="Código de primeiro acesso"
      name="code"
      description="Aparece no final do comando de instalação e em esteira status"
    >
      <UInput
        v-model="state.code"
        name="code"
        type="text"
        autocomplete="one-time-code"
        class="w-full"
      />
    </UFormField>
    <UAlert v-if="error" color="error" variant="soft" :title="error" />
    <UButton type="submit" block :loading="loading">Criar conta e entrar</UButton>
  </UForm>
</template>
