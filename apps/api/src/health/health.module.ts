import { type DynamicModule, Module, type Type } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { HEALTH_INDICATORS, type HealthIndicator } from './health-indicator.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';

export interface HealthModuleOptions {
  /** Módulos que exportam as classes listadas em `indicators`. */
  imports?: NonNullable<DynamicModule['imports']>;
  /** Classes injetáveis que implementam `HealthIndicator`. */
  indicators?: Type<HealthIndicator>[];
}

@Module({})
export class HealthModule {
  static register({ imports = [], indicators = [] }: HealthModuleOptions = {}): DynamicModule {
    return {
      module: HealthModule,
      imports,
      controllers: [HealthController],
      providers: [
        {
          provide: HEALTH_INDICATORS,
          useFactory: (...found: HealthIndicator[]) => found,
          inject: indicators,
        },
        {
          provide: HealthService,
          useFactory: (found: HealthIndicator[], env: Env) =>
            new HealthService(found, env.BACKUP_STATUS_PATH),
          inject: [HEALTH_INDICATORS, ENV],
        },
      ],
      exports: [HealthService],
    };
  }
}
