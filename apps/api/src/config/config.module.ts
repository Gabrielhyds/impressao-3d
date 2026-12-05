import { Global, Module } from '@nestjs/common';
import { loadEnv } from './env.js';

/** Token de injeção da configuração validada (tipo `Env`). */
export const ENV = Symbol('ENV');

// `useFactory` em vez de `useValue`: os imports são avaliados antes do corpo de `main.ts`,
// então um `loadEnv()` direto rodaria antes de `loadEnvFile()` carregar o .env.
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadEnv() }],
  exports: [ENV],
})
export class ConfigModule {}
