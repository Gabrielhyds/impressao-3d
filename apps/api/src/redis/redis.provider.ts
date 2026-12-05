import { Logger, type Provider } from '@nestjs/common';
import { createClient, type RedisClientType } from 'redis';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

/** Token do cliente Redis compartilhado (sessões, indicador de saúde). */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [ENV],
  useFactory: async (env: Env): Promise<RedisClientType> => {
    const logger = new Logger('Redis');
    const client: RedisClientType = createClient({
      url: env.REDIS_URL,
      // Sem fila offline: com o Redis fora, os comandos falham na hora em vez de esperar a
      // reconexão. O health reporta `down` e as rotas respondem erro em vez de ficar penduradas.
      disableOfflineQueue: true,
    });
    client.on('error', (error: Error) => logger.error(error.message));
    client.on('reconnecting', () => logger.warn('Reconectando ao Redis...'));
    await client.connect();
    return client;
  },
};
