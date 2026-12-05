import { Inject, Injectable } from '@nestjs/common';
import type { RedisClientType } from 'redis';
import type { HealthIndicator, HealthStatus } from '../health/health-indicator.js';
import { REDIS_CLIENT } from './redis.provider.js';

@Injectable()
export class RedisHealthIndicator implements HealthIndicator {
  readonly name = 'redis';

  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClientType) {}

  async check(): Promise<HealthStatus> {
    try {
      return (await this.client.ping()) === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }
}
