import { connectRedis } from '../src/redis/redis.provider.js';

const silent = { error: (): void => {}, warn: (): void => {} };

describe('conexão com o Redis no boot', () => {
  it('conecta e responde PING com um REDIS_URL válido', async () => {
    const client = await connectRedis(process.env.REDIS_URL ?? '', { logger: silent });
    try {
      await expect(client.ping()).resolves.toBe('PONG');
    } finally {
      client.destroy();
    }
  });

  it('com o Redis inacessível, desiste no prazo com mensagem clara e sem expor a senha', async () => {
    const started = Date.now();
    const error = await connectRedis('redis://:segredo@127.0.0.1:1/0', {
      logger: silent,
      connectTimeoutMs: 300,
    }).then(
      () => null,
      (reason: unknown) => reason as Error,
    );
    expect(error?.message).toMatch(/^Redis inacessível em redis:\/\/127\.0\.0\.1:1 /);
    expect(error?.message).not.toContain('segredo');
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
