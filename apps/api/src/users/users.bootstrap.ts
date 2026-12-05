import { CreateUserSchema } from '@esteira/shared';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { UsersService } from './users.service.js';

/**
 * Cria o primeiro administrador a partir de ADMIN_EMAIL, ADMIN_PASSWORD e ADMIN_NAME,
 * só quando ainda não existe nenhum usuário. Depois disso as variáveis podem ser apagadas.
 */
@Injectable()
export class UsersBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsersBootstrap.name);

  constructor(
    private readonly users: UsersService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = this.env;
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME) {
      this.logger.debug(
        'Sem administrador inicial: ADMIN_EMAIL, ADMIN_PASSWORD e ADMIN_NAME não estão todos definidos.',
      );
      return;
    }
    if ((await this.users.count()) > 0) {
      this.logger.debug('Sem administrador inicial: já existem usuários cadastrados.');
      return;
    }
    const parsed = CreateUserSchema.safeParse({
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      role: 'ADMIN',
    });
    if (!parsed.success) {
      const problems = parsed.error.issues
        .map((issue) => `ADMIN_${String(issue.path[0]).toUpperCase()}: ${issue.message}`)
        .join('; ');
      // Falha na subida: sem isso o dono só descobriria o problema ao tentar entrar.
      throw new Error(`Administrador inicial inválido. ${problems}`);
    }
    const user = await this.users.create(parsed.data);
    this.logger.log(`Administrador inicial criado: ${user.email}`);
  }
}
