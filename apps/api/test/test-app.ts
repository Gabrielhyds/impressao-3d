import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { RedisClientType } from 'redis';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ENV } from '../src/config/config.module.js';
import { type Env, loadEnv } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { REDIS_CLIENT } from '../src/redis/redis.provider.js';

export type TestAgent = ReturnType<typeof request.agent>;

export type TestApp = {
  app: NestExpressApplication;
  prisma: PrismaService;
  redis: RedisClientType;
  /** Cliente HTTP que guarda cookies entre chamadas, como um navegador. */
  agent: TestAgent;
  close(): Promise<void>;
};

export interface TestAppOverrides {
  /** Sobrescreve partes da configuração validada (ex.: `{ LOGIN_RATE_LIMIT: 5 }`). */
  env?: Partial<Env>;
  /** Controllers só de teste, registrados junto do AppModule. */
  controllers?: Type<unknown>[];
  /** Ajustes extras no módulo de teste (ex.: `overrideProvider`). */
  configure?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/** Sobe a aplicação inteira, com Postgres e Redis reais, do jeito que `main.ts` sobe. */
export async function createTestApp(overrides: TestAppOverrides = {}): Promise<TestApp> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: overrides.controllers ?? [],
  });
  if (overrides.env) {
    builder = builder.overrideProvider(ENV).useValue({ ...loadEnv(), ...overrides.env });
  }
  if (overrides.configure) builder = overrides.configure(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, app.get<Env>(ENV));
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    redis: app.get<RedisClientType>(REDIS_CLIENT),
    agent: request.agent(app.getHttpServer()),
    close: () => app.close(),
  };
}

/** Limpa as tabelas entre testes. */
export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "users" CASCADE');
}
