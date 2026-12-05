import type { Env } from '../config/env.js';
import { UsersBootstrap } from './users.bootstrap.js';
import type { UsersService } from './users.service.js';

const admin = {
  ADMIN_EMAIL: 'dono@exemplo.com',
  ADMIN_PASSWORD: 'senha-forte-1',
  ADMIN_NAME: 'Dono',
};

function setup(count: number, env: Partial<Env>) {
  const users = {
    count: vi.fn().mockResolvedValue(count),
    create: vi
      .fn()
      .mockImplementation(async (input: { email: string }) => ({ email: input.email })),
  };
  const bootstrap = new UsersBootstrap(users as unknown as UsersService, env as Env);
  return { users, bootstrap };
}

describe('UsersBootstrap', () => {
  it('cria o ADMIN inicial quando não há usuários e as três variáveis existem', async () => {
    const { users, bootstrap } = setup(0, admin);
    await bootstrap.onApplicationBootstrap();
    expect(users.create).toHaveBeenCalledWith({
      name: 'Dono',
      email: 'dono@exemplo.com',
      password: 'senha-forte-1',
      role: 'ADMIN',
    });
  });
  it('não cria nada quando já existem usuários', async () => {
    const { users, bootstrap } = setup(1, admin);
    await bootstrap.onApplicationBootstrap();
    expect(users.create).not.toHaveBeenCalled();
  });
  it('não cria nada quando falta ADMIN_PASSWORD', async () => {
    const { users, bootstrap } = setup(0, {
      ADMIN_EMAIL: admin.ADMIN_EMAIL,
      ADMIN_NAME: admin.ADMIN_NAME,
    });
    await bootstrap.onApplicationBootstrap();
    expect(users.create).not.toHaveBeenCalled();
    expect(users.count).not.toHaveBeenCalled();
  });
  it('falha com mensagem clara quando ADMIN_PASSWORD é curta demais', async () => {
    const { users, bootstrap } = setup(0, { ...admin, ADMIN_PASSWORD: 'curta' });
    await expect(bootstrap.onApplicationBootstrap()).rejects.toThrow(/ADMIN_PASSWORD/);
    expect(users.create).not.toHaveBeenCalled();
  });
});
