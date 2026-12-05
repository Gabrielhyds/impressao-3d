import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import type { RedisClientType } from 'redis';
import { RedisHealthIndicator } from './redis.health.js';
import { REDIS_CLIENT, redisClientProvider } from './redis.provider.js';

@Global()
@Module({
  providers: [redisClientProvider, RedisHealthIndicator],
  exports: [REDIS_CLIENT, RedisHealthIndicator],
})
export class RedisModule implements OnModuleDestroy {
  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClientType) {}

  async onModuleDestroy(): Promise<void> {
    if (this.client.isOpen) await this.client.close();
  }
}
