import type { RedisClientType } from 'redis';
import { RedisHealthIndicator } from './redis.health.js';

const clientWith = (ping: () => Promise<string>) => ({ ping }) as unknown as RedisClientType;

describe('RedisHealthIndicator', () => {
  it('chama-se redis', () => {
    expect(new RedisHealthIndicator(clientWith(async () => 'PONG')).name).toBe('redis');
  });
  it('responde up quando o PING devolve PONG', async () => {
    expect(await new RedisHealthIndicator(clientWith(async () => 'PONG')).check()).toBe('up');
  });
  it('responde down quando o PING falha', async () => {
    const client = clientWith(() => Promise.reject(new Error('conexão recusada')));
    expect(await new RedisHealthIndicator(client).check()).toBe('down');
  });
});
