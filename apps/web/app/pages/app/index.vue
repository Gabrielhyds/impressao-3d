<script setup lang="ts">
definePageMeta({ layout: 'app' });
useHead({ title: 'Início' });

type HealthReport = {
  status: 'ok' | 'degraded';
  checks: Record<string, 'up' | 'down'>;
  backup?: { status: string };
};
type Card = { title: string; state: 'ok' | 'down' | 'unknown' };

const api = useApi();
const {
  data,
  status: fetchStatus,
  refresh,
} = await useAsyncData('health', () =>
  // 503 (algo fora do ar) ainda traz o relatório; só falha de rede vira erro.
  api<HealthReport>('/health', { ignoreResponseError: true }),
);

function fromCheck(value: 'up' | 'down' | undefined): Card['state'] {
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
    {
      title: 'Backup',
      state: report?.backup ? (report.backup.status === 'ok' ? 'ok' : 'down') : 'unknown',
    },
  ];
});

const labels: Record<Card['state'], string> = {
  ok: 'ok',
  down: 'fora do ar',
  unknown: 'sem informação',
};
const colors: Record<Card['state'], 'success' | 'error' | 'neutral'> = {
  ok: 'success',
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
      </UCard>
    </div>
  </div>
</template>
