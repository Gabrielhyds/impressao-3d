import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule, ENV } from './config/config.module.js';
import type { Env } from './config/env.js';
import { HealthModule } from './health/health.module.js';
import { PrismaHealthIndicator } from './prisma/prisma.health.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          redact: ['req.headers.cookie', 'req.headers.authorization'],
          // O Docker consulta o health a cada poucos segundos; não vale uma linha de log cada.
          autoLogging: { ignore: (req) => req.url?.endsWith('/health') ?? false },
        },
      }),
    }),
    PrismaModule,
    HealthModule.register({ imports: [PrismaModule], indicators: [PrismaHealthIndicator] }),
  ],
})
export class AppModule {}
