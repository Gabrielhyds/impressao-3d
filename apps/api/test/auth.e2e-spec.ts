import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { Roles } from '../src/common/decorators/roles.decorator.js';
import {
  createTestApp,
  login,
  resetDb,
  seedUser,
  type TestAgent,
  type TestApp,
} from './test-app.js';

// Rota só de teste para provar o RolesGuard; a primeira rota real de ADMIN chega na Task 7.
@Controller('probe-admin')
@Roles('ADMIN')
class AdminProbeController {
  @Get()
  get(): { ok: true } {
    return { ok: true };
  }
}

describe('autenticação', () => {
  let t: TestApp;
  let agent: TestAgent;
  const ana = {
    name: 'Ana',
    email: 'ana@exemplo.com',
    password: 'senha-forte-1',
    role: 'ADMIN' as const,
  };

  beforeAll(async () => {
    t = await createTestApp({ controllers: [AdminProbeController] });
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    await seedUser(t.prisma, ana);
    agent = request.agent(t.app.getHttpServer());
  });

  it('login válido devolve o usuário e grava cookie HttpOnly SameSite=Lax', async () => {
    const res = await login(agent, 'ana@exemplo.com', 'senha-forte-1').expect(200);
    expect(res.body).toMatchObject({
      name: 'Ana',
      email: 'ana@exemplo.com',
      role: 'ADMIN',
      active: true,
    });
    expect(res.body).not.toHaveProperty('passwordHash');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/esteira\.sid=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    await agent
      .get('/api/v1/auth/me')
      .expect(200)
      .expect((r) => expect(r.body.email).toBe('ana@exemplo.com'));
  });

  it('aceita e-mail com maiúsculas e espaços', async () => {
    await login(agent, '  ANA@Exemplo.com ', 'senha-forte-1').expect(200);
  });

  it('senha errada devolve 401 com a mensagem padrão e sem cookie', async () => {
    const res = await login(agent, 'ana@exemplo.com', 'senha-errada-1').expect(401);
    expect(res.body.message).toBe('E-mail ou senha inválidos');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('e-mail desconhecido devolve a mesma mensagem', async () => {
    const res = await login(agent, 'ninguem@exemplo.com', 'senha-forte-1').expect(401);
    expect(res.body.message).toBe('E-mail ou senha inválidos');
  });

  it('usuário inativo não entra', async () => {
    await seedUser(t.prisma, {
      name: 'Bia',
      email: 'bia@exemplo.com',
      password: 'senha-forte-1',
      role: 'OPERATOR',
      active: false,
    });
    await login(agent, 'bia@exemplo.com', 'senha-forte-1').expect(401);
  });

  it('me sem sessão devolve 401', async () => {
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('logout encerra a sessão e limpa o cookie', async () => {
    await login(agent, 'ana@exemplo.com', 'senha-forte-1').expect(200);
    const res = await agent.post('/api/v1/auth/logout').expect(204);
    expect(String(res.headers['set-cookie'])).toMatch(/esteira\.sid=;/);
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('logout sem sessão também devolve 204', async () => {
    await agent.post('/api/v1/auth/logout').expect(204);
  });

  it('usuário desativado com sessão ativa é barrado e a sessão morre', async () => {
    await login(agent, 'ana@exemplo.com', 'senha-forte-1').expect(200);
    await t.prisma.user.update({ where: { email: 'ana@exemplo.com' }, data: { active: false } });
    await agent.get('/api/v1/auth/me').expect(401);
    // Reativar não devolve o acesso: a sessão antiga foi destruída, precisa entrar de novo.
    await t.prisma.user.update({ where: { email: 'ana@exemplo.com' }, data: { active: true } });
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('corpo inválido devolve 400 com issues', async () => {
    const res = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'x', password: '1' })
      .expect(400);
    expect(res.body.message).toBe('Dados inválidos');
    expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['email', 'password']),
    );
  });

  it('Origin diferente da PUBLIC_URL devolve 403', async () => {
    await agent
      .post('/api/v1/auth/login')
      .set('Origin', 'https://mal.exemplo')
      .send({ email: 'ana@exemplo.com', password: 'senha-forte-1' })
      .expect(403);
  });

  it('Origin igual à PUBLIC_URL passa', async () => {
    await agent
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: 'ana@exemplo.com', password: 'senha-forte-1' })
      .expect(200);
  });

  it('rota de ADMIN: anônimo recebe 401, operador 403, admin 200', async () => {
    await seedUser(t.prisma, {
      name: 'Caio',
      email: 'caio@exemplo.com',
      password: 'senha-forte-1',
      role: 'OPERATOR',
    });
    await agent.get('/api/v1/probe-admin').expect(401);
    await login(agent, 'caio@exemplo.com', 'senha-forte-1').expect(200);
    const res = await agent.get('/api/v1/probe-admin').expect(403);
    expect(res.body.message).toBe('Sem permissão');
    const admin = request.agent(t.app.getHttpServer());
    await login(admin, 'ana@exemplo.com', 'senha-forte-1').expect(200);
    await admin.get('/api/v1/probe-admin').expect(200);
  });

  it('sexta tentativa de login no mesmo minuto devolve 429', async () => {
    const limited = await createTestApp({ env: { LOGIN_RATE_LIMIT: 5 } });
    try {
      for (let i = 0; i < 5; i++) {
        await login(limited.agent, 'ana@exemplo.com', 'senha-errada-1').expect(401);
      }
      await login(limited.agent, 'ana@exemplo.com', 'senha-errada-1').expect(429);
    } finally {
      await limited.close();
    }
  });

  it('em produção, atrás de proxy HTTPS, o cookie é Secure', async () => {
    const prod = await createTestApp({
      env: { NODE_ENV: 'production', PUBLIC_URL: 'https://painel.exemplo.com' },
    });
    try {
      const res = await prod.agent
        .post('/api/v1/auth/login')
        .set('X-Forwarded-Proto', 'https')
        .send({ email: 'ana@exemplo.com', password: 'senha-forte-1' })
        .expect(200);
      expect(String(res.headers['set-cookie'])).toMatch(/Secure/);
    } finally {
      await prod.close();
    }
  });

  it('em produção com PUBLIC_URL http (sem domínio), o cookie não é Secure e o login vale', async () => {
    const local = await createTestApp({
      env: { NODE_ENV: 'production', PUBLIC_URL: 'http://localhost' },
    });
    try {
      const res = await local.agent
        .post('/api/v1/auth/login')
        .set('X-Forwarded-Proto', 'http')
        .send({ email: 'ana@exemplo.com', password: 'senha-forte-1' })
        .expect(200);
      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/esteira\.sid=/);
      expect(cookie).not.toMatch(/Secure/);
      await local.agent.get('/api/v1/auth/me').expect(200);
    } finally {
      await local.close();
    }
  });
});
