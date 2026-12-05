import { Inject, Injectable } from '@nestjs/common';
import { HEALTH_INDICATORS, type HealthIndicator, type HealthStatus } from './health-indicator.js';

/** Tempo máximo de cada verificação. Estourou: conta como `down`. */
export const HEALTH_CHECK_TIMEOUT_MS = 2000;

export type HealthReport = {
  status: 'ok' | 'degraded';
  checks: Record<string, HealthStatus>;
};

@Injectable()
export class HealthService {
  constructor(@Inject(HEALTH_INDICATORS) private readonly indicators: readonly HealthIndicator[]) {}

  async report(): Promise<HealthReport> {
    const results = await Promise.all(
      this.indicators.map(
        async (indicator) => [indicator.name, await checkWithTimeout(indicator)] as const,
      ),
    );
    const checks = Object.fromEntries(results);
    const status = results.every(([, state]) => state === 'up') ? 'ok' : 'degraded';
    return { status, checks };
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
