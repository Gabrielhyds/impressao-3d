/** Estado de cada dependência verificada pelo health da API. */
export type HealthStatus = 'up' | 'down';

/** Situação do backup diário, lida do status.json escrito pelo container de backup. */
export type BackupStatus = {
  /** `unknown`: sem arquivo ou sem sucesso registrado; `stale`: último sucesso há mais de 36 h. */
  status: 'ok' | 'stale' | 'error' | 'unknown';
  lastSuccessAt: string | null;
  externalCopyConfigured: boolean;
  lastError: string | null;
};

/** Resposta de GET /api/v1/health. O backup não altera `status` (não vira 503). */
export type HealthReport = {
  status: 'ok' | 'degraded';
  checks: Record<string, HealthStatus>;
  backup: BackupStatus;
};
