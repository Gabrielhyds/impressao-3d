import type { UserDto } from '@esteira/shared';
import request from 'supertest';
import {
  createTestApp,
  login,
  resetDb,
  seedUser,
  type TestAgent,
  type TestApp,
} from './test-app.js';

describe('gestão de usuários', () => {
  let t: TestApp;
  let agent: TestAgent;
  let operator: TestAgent;
  let ana: UserDto;
  let bia: UserDto;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    ana = await seedUser(t.prisma, {
      name: 'Ana',
      email: 'ana@exemplo.com',
      password: 'senha-forte-1',
      role: 'ADMIN',
    });
    bia = await seedUser(t.prisma, {
      name: 'Bia',
      email: 'bia@exemplo.com',
      password: 'senha-forte-1',
      role: 'OPERATOR',
    });
    agent = request.agent(t.app.getHttpServer());
    await login(agent, 'ana@exemplo.com', 'senha-forte-1').expect(200);
    operator = request.agent(t.app.getHttpServer());
    await login(operator, 'bia@exemplo.com', 'senha-forte-1').expect(200);
  });

  it('ADMIN cria usuário e vê a lista em ordem de nome', async () => {
    const created = await agent
      .post('/api/v1/users')
      .send({
        name: 'Caio',
        email: 'caio@exemplo.com',
        password: 'senha-forte-1',
        role: 'OPERATOR',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Caio',
      email: 'caio@exemplo.com',
      role: 'OPERATOR',
      active: true,
    });
    expect(created.body).not.toHaveProperty('passwordHash');
    const res = await agent.get('/api/v1/users').expect(200);
    expect(res.body.map((u: UserDto) => u.email)).toEqual([
      'ana@exemplo.com',
      'bia@exemplo.com',
      'caio@exemplo.com',
    ]);
  });

  it('e-mail duplicado devolve 409', async () => {
    const res = await agent
      .post('/api/v1/users')
      .send({
        name: 'Outra',
        email: 'bia@exemplo.com',
        password: 'senha-forte-1',
        role: 'OPERATOR',
      })
      .expect(409);
    expect(res.body.message).toBe('Já existe um usuário com este e-mail');
  });

  it('OPERATOR não lista, não cria nem edita usuários', async () => {
    await operator.get('/api/v1/users').expect(403);
    await operator
      .post('/api/v1/users')
      .send({ name: 'X', email: 'x@exemplo.com', password: 'senha-forte-1', role: 'ADMIN' })
      .expect(403);
    await operator.patch(`/api/v1/users/${bia.id}`).send({ role: 'ADMIN' }).expect(403);
  });

  it('anônimo recebe 401', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/users').expect(401);
  });

  it('perfil inválido devolve 400', async () => {
    await agent
      .post('/api/v1/users')
      .send({ name: 'X', email: 'x@exemplo.com', password: 'senha-forte-1', role: 'CHEFE' })
      .expect(400);
  });

  it('ADMIN não desativa a si mesmo', async () => {
    const res = await agent.patch(`/api/v1/users/${ana.id}`).send({ active: false }).expect(400);
    expect(res.body.message).toBe('Você não pode desativar o próprio usuário');
  });

  it('usuário desativado perde a sessão na próxima requisição', async () => {
    await operator.get('/api/v1/auth/me').expect(200);
    const res = await agent.patch(`/api/v1/users/${bia.id}`).send({ active: false }).expect(200);
    expect(res.body.active).toBe(false);
    await operator.get('/api/v1/auth/me').expect(401);
  });

  it('nova senha definida pelo ADMIN passa a valer', async () => {
    await agent.patch(`/api/v1/users/${bia.id}`).send({ password: 'outra-senha-9' }).expect(200);
    await login(request.agent(t.app.getHttpServer()), 'bia@exemplo.com', 'outra-senha-9').expect(
      200,
    );
    await login(request.agent(t.app.getHttpServer()), 'bia@exemplo.com', 'senha-forte-1').expect(
      401,
    );
  });

  it('campo desconhecido no PATCH (e-mail) devolve 400', async () => {
    await agent.patch(`/api/v1/users/${bia.id}`).send({ email: 'nova@exemplo.com' }).expect(400);
  });

  it('id inexistente devolve 404', async () => {
    const res = await agent
      .patch('/api/v1/users/00000000-0000-7000-8000-000000000000')
      .send({ name: 'Zé' })
      .expect(404);
    expect(res.body.message).toBe('Usuário não encontrado');
  });
});
