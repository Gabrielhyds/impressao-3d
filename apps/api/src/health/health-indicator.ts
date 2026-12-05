export type HealthStatus = 'up' | 'down';

/** Uma dependência externa (Postgres, Redis...) que sabe dizer se está acessível. */
export interface HealthIndicator {
  readonly name: string;
  check(): Promise<HealthStatus>;
}

/**
 * Token do array de indicadores. Cada módulo de infraestrutura exporta a sua classe
 * indicadora e `HealthModule.register({ imports, indicators })` as reúne aqui.
 */
export const HEALTH_INDICATORS = Symbol('HEALTH_INDICATORS');
