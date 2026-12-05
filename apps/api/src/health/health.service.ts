import type { HealthReport } from '@esteira/shared';
import { readBackupStatus } from './backup-status.js';
import { type HealthIndicator, type HealthStatus } from './health-indicator.js';

export type { HealthReport };

/** Tempo máximo de cada verificação. Estourou: conta como `down`. */
export const HEALTH_CHECK_TIMEOUT_MS = 2000;

/** Construído pelo HealthModule com os indicadores e o caminho do status.json (BACKUP_STATUS_PATH). */
export class HealthService {
  constructor(
    private readonly indicators: readonly HealthIndicator[],
    private readonly backupStatusPath: string,
  ) {}

  async report(): Promise<HealthReport> {
    const [results, backup] = await Promise.all([
      Promise.all(
        this.indicators.map(
          async (indicator) => [indicator.name, await checkWithTimeout(indicator)] as const,
        ),
      ),
      readBackupStatus(this.backupStatusPath, new Date()),
    ]);
    const checks = Object.fromEntries(results);
    // Backup atrasado ou com erro não derruba o health (não vira 503); o painel mostra o aviso.
    const status = results.every(([, state]) => state === 'up') ? 'ok' : 'degraded';
    return { status, checks, backup };
  }
}

async function checkWithTimeout(indicator: HealthIndicator): Promise<HealthStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<HealthStatus>((resolve) => {
    timer = setTimeout(() => resolve('down'), HEALTH_CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([indicator.check(), timeout]);
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}
