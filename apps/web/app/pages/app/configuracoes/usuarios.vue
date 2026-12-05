<script setup lang="ts">
import type { CreateUserInput, Role, UpdateUserInput, UserDto } from '@esteira/shared';
import type { TableColumn } from '@nuxt/ui';

definePageMeta({ layout: 'app' });
useHead({ title: 'Usuários' });

const api = useApi();
const toast = useToast();

const {
  data: users,
  status,
  error,
  refresh,
} = await useAsyncData('users', () => api<UserDto[]>('/users'));

const roleLabel: Record<Role, string> = { ADMIN: 'Administrador', OPERATOR: 'Operador' };

const columns: TableColumn<UserDto>[] = [
  { accessorKey: 'name', header: 'Nome' },
  { accessorKey: 'email', header: 'E-mail' },
  { accessorKey: 'role', header: 'Perfil' },
  { accessorKey: 'active', header: 'Ativo' },
  { id: 'actions', header: '' },
];

const modalOpen = ref(false);
const editing = ref<UserDto | null>(null);
const saving = ref(false);

function openCreate(): void {
  editing.value = null;
  modalOpen.value = true;
}

function openEdit(user: UserDto): void {
  editing.value = user;
  modalOpen.value = true;
}

function statusOf(err: unknown): number | undefined {
  const e = err as { statusCode?: number; response?: { status?: number } } | null;
  return e?.statusCode ?? e?.response?.status;
}

/** A API responde com `message` legível (409 e-mail repetido, 400 dados inválidos). */
function messageOf(err: unknown): string {
  const e = err as { data?: { message?: unknown } } | null;
  const message = e?.data?.message;
  return typeof message === 'string' ? message : 'Não foi possível salvar. Tente de novo.';
}

async function save(input: CreateUserInput | UpdateUserInput): Promise<void> {
  saving.value = true;
  try {
    if (editing.value) {
      if (Object.keys(input).length === 0) {
        modalOpen.value = false;
        return;
      }
      await api(`/users/${editing.value.id}`, { method: 'PATCH', body: input });
      toast.add({ title: 'Usuário atualizado', color: 'success' });
    } else {
      await api('/users', { method: 'POST', body: input });
      toast.add({ title: 'Usuário criado', color: 'success' });
    }
    modalOpen.value = false;
    await refresh();
  } catch (err) {
    toast.add({ title: messageOf(err), color: 'error' });
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold">Usuários</h1>
      <UButton icon="i-lucide-plus" @click="openCreate">Novo usuário</UButton>
    </div>

    <UAlert
      v-if="status === 'error' && statusOf(error) === 403"
      color="warning"
      variant="soft"
      title="Você não tem permissão para gerenciar usuários."
    />
    <UAlert
      v-else-if="status === 'error'"
      color="error"
      variant="soft"
      title="Não foi possível carregar os usuários."
      :actions="[{ label: 'Tentar de novo', onClick: () => void refresh() }]"
    />

    <UCard v-else>
      <UTable :data="users ?? []" :columns="columns" :loading="status === 'pending'">
        <template #role-cell="{ row }">{{ roleLabel[row.original.role] }}</template>
        <template #active-cell="{ row }">
          <UBadge :color="row.original.active ? 'success' : 'neutral'" variant="subtle">
            {{ row.original.active ? 'Sim' : 'Não' }}
          </UBadge>
        </template>
        <template #actions-cell="{ row }">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-pencil"
            @click="openEdit(row.original)"
          >
            Editar
          </UButton>
        </template>
      </UTable>
    </UCard>

    <UModal
      v-model:open="modalOpen"
      :title="editing ? 'Editar usuário' : 'Novo usuário'"
      :description="editing ? editing.email : 'Quem vai acessar o painel e com qual perfil.'"
    >
      <template #body>
        <UsersUserForm
          :key="editing?.id ?? 'novo'"
          :mode="editing ? 'edit' : 'create'"
          :user="editing ?? undefined"
          :loading="saving"
          @submit="save"
        />
      </template>
    </UModal>
  </div>
</template>
