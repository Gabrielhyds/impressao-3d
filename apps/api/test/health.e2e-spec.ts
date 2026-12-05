import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ENV } from '../src/config/config.module.js';
import type { Env } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';
import { HEALTH_INDICATORS } from '../src/health/health-indicator.js';

async function createApp(
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<NestExpressApplication> {
  const moduleRef = await customize(Test.createTestingModule({ imports: [AppModule] })).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, app.get<Env>(ENV));
  return app.init();
}

describe('GET /api/v1/health', () => {
  let app: NestExpressApplication;
  afterEach(() => app.close());

  it('responde 200 com status ok sem indicadores', async () => {
    app = await createApp();
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok', checks: {} });
  });

  it('responde 503 com o relatório quando um indicador está down', async () => {
    app = await createApp((b) =>
      b
        .overrideProvider(HEALTH_INDICATORS)
        .useValue([{ name: 'postgres', check: async () => 'down' as const }]),
    );
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(503)
      .expect({ status: 'degraded', checks: { postgres: 'down' } });
  });

  it('envia os cabeçalhos de segurança do helmet', async () => {
    app = await createApp();
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
