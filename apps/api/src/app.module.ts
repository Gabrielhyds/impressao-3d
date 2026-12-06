import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module.js';
import { ConfigModule, ENV } from './config/config.module.js';
import type { Env } from './config/env.js';
import { HealthModule } from './health/health.module.js';
import { PrismaHealthIndicator } from './prisma/prisma.health.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisHealthIndicator } from './redis/redis.health.js';
import { RedisModule } from './redis/redis.module.js';
import { SetupModule } from './setup/setup.module.js';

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
    // Sem guard global: só a rota de login usa o ThrottlerGuard, então este limite é o do login.
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        throttlers: [{ ttl: env.LOGIN_RATE_TTL_MS, limit: env.LOGIN_RATE_LIMIT }],
        errorMessage: 'Muitas tentativas. Aguarde um minuto e tente de novo.',
      }),
    }),
    PrismaModule,
    RedisModule,
    AuthModule,
    SetupModule,
    HealthModule.register({
      imports: [PrismaModule, RedisModule],
      indicators: [PrismaHealthIndicator, RedisHealthIndicator],
    }),
  ],
})
export class AppModule {}
