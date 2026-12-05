import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { RedisClientType } from 'redis';
import type { Env } from './config/env.js';
import { REDIS_CLIENT } from './redis/redis.provider.js';
import { configureSession } from './session/session.setup.js';

export const API_PREFIX = 'api/v1';

/** Configuração comum ao `bootstrap()` e aos testes de ponta a ponta. */
export function configureApp(app: NestExpressApplication, env: Env): void {
  app.setGlobalPrefix(API_PREFIX);
  app.use(helmet());
  if (env.NODE_ENV === 'production') {
    // Atrás do Caddy: o IP real vem em X-Forwarded-For e o cookie Secure precisa saber que é HTTPS.
    app.set('trust proxy', 1);
  }
  configureSession(app, env, app.get<RedisClientType>(REDIS_CLIENT));
}
