import { HEALTH_INDICATORS } from '../src/health/health-indicator.js';
import { createTestApp, type TestApp } from './test-app.js';

describe('GET /api/v1/health', () => {
  let t: TestApp;
  afterEach(() => t.close());

  it('responde 200 com status ok, postgres e redis up', async () => {
    t = await createTestApp();
    await t.agent
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok', checks: { postgres: 'up', redis: 'up' } });
  });

  it('responde 503 com o relatório quando um indicador está down', async () => {
    t = await createTestApp({
      configure: (b) =>
        b
          .overrideProvider(HEALTH_INDICATORS)
          .useValue([{ name: 'postgres', check: async () => 'down' as const }]),
    });
    await t.agent
      .get('/api/v1/health')
      .expect(503)
      .expect({ status: 'degraded', checks: { postgres: 'down' } });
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
