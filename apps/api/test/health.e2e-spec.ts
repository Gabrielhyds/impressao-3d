import { fileURLToPath } from 'node:url';
import { HEALTH_INDICATORS } from '../src/health/health-indicator.js';
import { createTestApp, type TestApp } from './test-app.js';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe('GET /api/v1/health', () => {
  let t: TestApp;
  afterEach(() => t.close());

  it('responde 200 com status ok, postgres e redis up e o backup em dia', async () => {
    t = await createTestApp({ env: { BACKUP_STATUS_PATH: fixture('backup-status.json') } });
    const res = await t.agent.get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      checks: { postgres: 'up', redis: 'up' },
      backup: {
        status: 'ok',
        lastSuccessAt: '2099-01-01T00:00:00Z',
        externalCopyConfigured: true,
        lastError: null,
      },
    });
  });

  it('responde 503 com o relatório quando um indicador está down', async () => {
    t = await createTestApp({
      configure: (b) =>
        b
          .overrideProvider(HEALTH_INDICATORS)
          .useValue([{ name: 'postgres', check: async () => 'down' as const }]),
    });
    const res = await t.agent.get('/api/v1/health').expect(503);
    expect(res.body).toMatchObject({ status: 'degraded', checks: { postgres: 'down' } });
  });

  it('sem status.json o backup é unknown e o health continua 200', async () => {
    t = await createTestApp({ env: { BACKUP_STATUS_PATH: '/nao/existe/status.json' } });
    const res = await t.agent.get('/api/v1/health').expect(200);
    expect(res.body.backup).toEqual({
      status: 'unknown',
      lastSuccessAt: null,
      externalCopyConfigured: false,
      lastError: null,
    });
  });

  it('backup com erro aparece no relatório sem virar 503', async () => {
    t = await createTestApp({ env: { BACKUP_STATUS_PATH: fixture('backup-status-error.json') } });
    const res = await t.agent.get('/api/v1/health').expect(200);
    expect(res.body.backup).toMatchObject({ status: 'error', lastError: 'pg_dump: falhou' });
  });

  it('não cria cookie de sessão em requisição anônima', async () => {
    t = await createTestApp();
    const res = await t.agent.get('/api/v1/health').expect(200);
    expect(res.get('Set-Cookie')).toBeUndefined();
  });

  it('envia os cabeçalhos de segurança do helmet', async () => {
    t = await createTestApp();
    const res = await t.agent.get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
