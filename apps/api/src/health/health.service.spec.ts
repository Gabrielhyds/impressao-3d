import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const up = { name: 'a', check: async () => 'up' as const };
  const down = { name: 'b', check: async () => 'down' as const };
  const slow = {
    name: 'c',
    check: () => new Promise<'up'>((resolve) => setTimeout(() => resolve('up'), 5000)),
  };
  const broken = {
    name: 'd',
    check: async (): Promise<'up'> => {
      throw new Error('conexão recusada');
    },
  };

  // Caminho inexistente: o backup aparece como `unknown` e não interfere no status geral.
  const noBackup = '/nao/existe/status.json';

  afterEach(() => vi.useRealTimers());

  it('é ok quando todos os indicadores estão up', async () => {
    const report = await new HealthService([up], noBackup).report();
    expect(report).toMatchObject({ status: 'ok', checks: { a: 'up' } });
  });
  it('inclui a situação do backup sem alterar o status geral', async () => {
    const report = await new HealthService([up], noBackup).report();
    expect(report.status).toBe('ok');
    expect(report.backup).toEqual({
      status: 'unknown',
      lastSuccessAt: null,
      externalCopyConfigured: false,
      lastError: null,
    });
  });
  it('é degraded quando um indicador está down', async () => {
    const report = await new HealthService([up, down], noBackup).report();
    expect(report.status).toBe('degraded');
    expect(report.checks.b).toBe('down');
  });
  it('trata indicador que demora mais de 2 s como down', async () => {
    vi.useFakeTimers();
    const pending = new HealthService([slow], noBackup).report();
    await vi.advanceTimersByTimeAsync(2001);
    await expect(pending).resolves.toMatchObject({ status: 'degraded', checks: { c: 'down' } });
  });
  it('trata indicador que lança erro como down', async () => {
    const report = await new HealthService([broken], noBackup).report();
    expect(report).toMatchObject({ status: 'degraded', checks: { d: 'down' } });
  });
});
