import { Logger, type Provider } from '@nestjs/common';
import { createClient, type RedisClientType } from 'redis';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

/** Token do cliente Redis compartilhado (sessões, indicador de saúde). */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

/** Prazo da primeira conexão no boot. Depois de conectado, a reconexão é automática e sem limite. */
export const REDIS_CONNECT_TIMEOUT_MS = 10_000;

interface RedisLogger {
  error(message: string): void;
  warn(message: string): void;
}

interface ConnectRedisOptions {
  logger?: RedisLogger;
  connectTimeoutMs?: number;
}

/**
 * Cria o cliente e espera a primeira conexão, com prazo. Sem o prazo, com o Redis fora no boot a
 * API ficaria "subindo" para sempre: sem porta aberta e sem log (o Nest segura os logs até
 * terminar de subir). Falhar com mensagem clara deixa o Docker reiniciar e o dono entender.
 */
export async function connectRedis(
  url: string,
  options: ConnectRedisOptions = {},
): Promise<RedisClientType> {
  const { logger = new Logger('Redis'), connectTimeoutMs = REDIS_CONNECT_TIMEOUT_MS } = options;
  const client: RedisClientType = createClient({
    url,
    // Sem fila offline: com o Redis fora, os comandos falham na hora em vez de esperar a
    // reconexão. O health reporta `down` e as rotas respondem erro em vez de ficar penduradas.
    disableOfflineQueue: true,
  });
  client.on('error', (error: Error) => logger.error(error.message));
  client.on('reconnecting', () => logger.warn('Reconectando ao Redis...'));

  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      client.destroy();
      reject(
        new Error(
          `Redis inacessível em ${redactUrl(url)} após ${connectTimeoutMs / 1000} s. ` +
            'Confira REDIS_URL e se o Redis está no ar.',
        ),
      );
    }, connectTimeoutMs);
  });
  try {
    await Promise.race([client.connect(), deadline]);
  } finally {
    clearTimeout(timer);
  }
  return client;
}

/** `redis://:senha@host:6379/0` vira `redis://host:6379`: a senha nunca vai para o log. */
function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '(REDIS_URL inválida)';
  }
}

export const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [ENV],
  useFactory: (env: Env): Promise<RedisClientType> => connectRedis(env.REDIS_URL),
};
