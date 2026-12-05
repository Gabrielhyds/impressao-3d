<script setup lang="ts">
import {
  type CreateUserInput,
  CreateUserSchema,
  NameSchema,
  PasswordSchema,
  Role,
  type UpdateUserInput,
  type UserDto,
} from '@esteira/shared';
import type { FormSubmitEvent, SelectItem } from '@nuxt/ui';
import { z } from 'zod';

const props = defineProps<{
  mode: 'create' | 'edit';
  /** Usuário em edição; obrigatório no modo `edit`. */
  user?: UserDto;
  loading?: boolean;
}>();
const emit = defineEmits<{ submit: [input: CreateUserInput | UpdateUserInput] }>();

// No modo edit a senha é opcional: em branco quer dizer "manter a atual".
const EditFormSchema = z.object({
  name: NameSchema,
  role: Role,
  active: z.boolean(),
  password: z.preprocess((value) => (value === '' ? undefined : value), PasswordSchema.optional()),
});
type EditFormOutput = z.output<typeof EditFormSchema>;

const schema = computed(() => (props.mode === 'create' ? CreateUserSchema : EditFormSchema));

const state = reactive({
  name: props.user?.name ?? '',
  email: props.user?.email ?? '',
  password: '',
  role: props.user?.role ?? ('OPERATOR' as Role),
  active: props.user?.active ?? true,
});

const roleItems: SelectItem[] = [
  { label: 'Administrador', value: 'ADMIN' },
  { label: 'Operador', value: 'OPERATOR' },
];

function onSubmit(event: FormSubmitEvent<CreateUserInput | EditFormOutput>): void {
  if (props.mode === 'create') {
    // `event.data` já passou pelo CreateUserSchema (e-mail normalizado, campos extras removidos).
    emit('submit', event.data as CreateUserInput);
    return;
  }
  // Modo edit: só o que mudou em relação ao usuário recebido.
  const data = event.data as EditFormOutput;
  const changes: UpdateUserInput = {};
  if (data.name !== props.user?.name) changes.name = data.name;
  if (data.role !== props.user?.role) changes.role = data.role;
  if (data.active !== props.user?.active) changes.active = data.active;
  if (data.password !== undefined) changes.password = data.password;
  emit('submit', changes);
}
</script>

<template>
  <UForm :schema="schema" :state="state" class="space-y-4" @submit="onSubmit">
    <UFormField label="Nome" name="name">
      <UInput v-model="state.name" name="name" autocomplete="name" class="w-full" />
    </UFormField>
    <UFormField label="E-mail" name="email">
      <UInput
        v-model="state.email"
        name="email"
        type="text"
        inputmode="email"
        autocomplete="off"
        :disabled="mode === 'edit'"
        class="w-full"
      />
      <template v-if="mode === 'edit'" #help>O e-mail não pode ser alterado.</template>
    </UFormField>
    <UFormField :label="mode === 'create' ? 'Senha' : 'Nova senha'" name="password">
      <UInput
        v-model="state.password"
        name="password"
        type="password"
        autocomplete="new-password"
        class="w-full"
      />
      <template v-if="mode === 'edit'" #help>Deixe em branco para manter a senha atual.</template>
    </UFormField>
    <UFormField label="Perfil" name="role">
      <USelect v-model="state.role" :items="roleItems" class="w-full" />
    </UFormField>
    <UFormField v-if="mode === 'edit'" name="active">
      <USwitch v-model="state.active" label="Ativo" />
    </UFormField>
    <div class="flex justify-end">
      <UButton type="submit" :loading="loading">Salvar</UButton>
    </div>
  </UForm>
</template>
