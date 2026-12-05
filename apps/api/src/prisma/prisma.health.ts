import { Injectable } from '@nestjs/common';
import type { HealthIndicator, HealthStatus } from '../health/health-indicator.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaHealthIndicator implements HealthIndicator {
  readonly name = 'postgres';

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthStatus> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'up';
    } catch {
      return 'down';
    }
  }
}
