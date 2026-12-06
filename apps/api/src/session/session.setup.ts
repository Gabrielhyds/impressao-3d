import type { INestApplication } from '@nestjs/common';
import { RedisStore } from 'connect-redis';
import session from 'express-session';
import type { RedisClientType } from 'redis';
import type { Env } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'esteira.sid';
export const SESSION_KEY_PREFIX = 'esteira:sess:';
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Sessão em cookie assinado, com os dados no Redis. O cookie só é criado quando a sessão
 * ganha dados (login) e é renovado a cada requisição (`rolling`): quem usa o painel todo dia
 * não é desconectado; quem fica 7 dias sem entrar, sim.
 */
export function configureSession(app: INestApplication, env: Env, client: RedisClientType): void {
  app.use(
    session({
      store: new RedisStore({ client, prefix: SESSION_KEY_PREFIX }),
      name: SESSION_COOKIE_NAME,
      secret: env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        // O endereço público decide: em https o navegador exige Secure; em http (instalação sem
        // domínio, ou desenvolvimento) o Secure faria o navegador descartar o cookie.
        secure: new URL(env.PUBLIC_URL).protocol === 'https:',
        maxAge: SESSION_MAX_AGE_MS,
        path: '/',
      },
    }),
  );
}
