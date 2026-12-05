<script setup lang="ts">
import type { HealthReport } from '@esteira/shared';
import type { CardState } from '~/utils/backup-card';

definePageMeta({ layout: 'app' });
useHead({ title: 'Início' });

type Card = { title: string; state: CardState; detail?: string };

const api = useApi();
const {
  data,
  status: fetchStatus,
  refresh,
} = await useAsyncData('health', () =>
  // 503 (algo fora do ar) ainda traz o relatório; só falha de rede vira erro.
  api<HealthReport>('/health', { ignoreResponseError: true }),
);

function fromCheck(value: 'up' | 'down' | undefined): CardState {
  if (value === undefined) return 'unknown';
  return value === 'up' ? 'ok' : 'down';
}

const cards = computed<Card[]>(() => {
  const report = data.value;
  const apiUp = fetchStatus.value === 'success' && report !== null;
  return [
    { title: 'API', state: apiUp ? 'ok' : 'down' },
    { title: 'Banco de dados', state: fromCheck(report?.checks.postgres) },
    { title: 'Redis', state: fromCheck(report?.checks.redis) },
    { title: 'Backup', ...backupCard(report?.backup) },
  ];
});

const labels: Record<CardState, string> = {
  ok: 'ok',
  warn: 'atenção',
  down: 'fora do ar',
  unknown: 'sem informação',
};
const colors: Record<CardState, 'success' | 'warning' | 'error' | 'neutral'> = {
  ok: 'success',
  warn: 'warning',
  down: 'error',
  unknown: 'neutral',
};
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold">Início</h1>
      <UButton
        icon="i-lucide-refresh-cw"
        color="neutral"
        variant="outline"
        :loading="fetchStatus === 'pending'"
        @click="refresh()"
      >
        Atualizar
      </UButton>
    </div>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <UCard v-for="card in cards" :key="card.title">
        <p class="text-sm text-muted">{{ card.title }}</p>
        <UBadge :color="colors[card.state]" variant="subtle" class="mt-2">
          {{ labels[card.state] }}
        </UBadge>
        <p v-if="card.detail" class="mt-2 text-xs text-muted">{{ card.detail }}</p>
      </UCard>
    </div>
  </div>
</template>
