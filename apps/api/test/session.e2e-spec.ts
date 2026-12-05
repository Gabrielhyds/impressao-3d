import { Controller, Get, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../src/common/decorators/public.decorator.js';
import {
  SESSION_COOKIE_NAME,
  SESSION_KEY_PREFIX,
  SESSION_MAX_AGE_MS,
} from '../src/session/session.setup.js';
import { createTestApp, type TestApp } from './test-app.js';

// Rota só de teste: o login de verdade chega na Task 6. Aqui interessa o mecanismo da sessão.
@Public()
@Controller('probe-sessao')
class SessionProbeController {
  @Get('entrar')
  enter(@Req() req: Request): { ok: true } {
    req.session.userId = 'u1';
    return { ok: true };
  }

  @Get('quem')
  who(@Req() req: Request): { userId: string | null } {
    return { userId: req.session.userId ?? null };
  }
}

describe('sessão em cookie com Redis', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp({ controllers: [SessionProbeController] });
    await t.redis.flushDb();
  });
  afterEach(() => t.close());

  it('não cria cookie enquanto a sessão não tem dados', async () => {
    const res = await t.agent.get('/api/v1/probe-sessao/quem').expect(200);
    expect(res.body).toEqual({ userId: null });
    expect(res.get('Set-Cookie')).toBeUndefined();
  });

  it('cria o cookie esteira.sid HttpOnly, SameSite=Lax e de 7 dias quando a sessão ganha dados', async () => {
    const res = await t.agent.get('/api/v1/probe-sessao/entrar').expect(200);
    const cookie = res.get('Set-Cookie')?.[0] ?? '';
    expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE_NAME.replace('.', '\\.')}=`));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    // express-session grava Expires (não Max-Age): deve cair daqui a 7 dias, com folga de 1 minuto.
    const expires = Date.parse(/Expires=([^;]+)/.exec(cookie)?.[1] ?? '');
    expect(Math.abs(expires - Date.now() - SESSION_MAX_AGE_MS)).toBeLessThan(60_000);
    // Fora de produção o cookie não é Secure, senão o navegador o descarta em http://localhost.
    expect(cookie).not.toMatch(/Secure/);
  });

  it('guarda a sessão no Redis com o prefixo esteira:sess: e a reconhece na chamada seguinte', async () => {
    await t.agent.get('/api/v1/probe-sessao/entrar').expect(200);
    await t.agent.get('/api/v1/probe-sessao/quem').expect(200).expect({ userId: 'u1' });
    const keys = await t.redis.keys(`${SESSION_KEY_PREFIX}*`);
    expect(keys).toHaveLength(1);
    const ttl = await t.redis.ttl(keys[0]!);
    expect(ttl).toBeGreaterThan(604800 - 60);
  });

  it('não reconhece a sessão em outro cliente sem o cookie', async () => {
    await t.agent.get('/api/v1/probe-sessao/entrar').expect(200);
    const outro = await createTestApp();
    try {
      await outro.agent.get('/api/v1/probe-sessao/quem').expect(404);
    } finally {
      await outro.close();
    }
  });
});
