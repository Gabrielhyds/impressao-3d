import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { type Env, loadEnv } from './config/env.js';
import { loadEnvFile } from './config/load-env-file.js';
import { configureApp } from './configure-app.js';

// Primeiro de tudo: o Node não lê .env sozinho. Em produção não há arquivo e nada acontece.
loadEnvFile();

function readEnvOrExit(): Env {
  try {
    return loadEnv();
  } catch (error) {
    // Antes do logger existir. Sai com código 1 para o Docker reiniciar e o erro aparecer no log.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  const env = readEnvOrExit();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app, env);
  app.enableShutdownHooks();
  await app.listen(env.PORT);
}

await bootstrap();
