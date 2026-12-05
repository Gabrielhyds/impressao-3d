import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { type SessionUser, UsersService } from '../users/users.service.js';
import { PasswordService } from './password.service.js';

@Injectable()
export class AuthService {
  /**
   * Hash de uma senha aleatória, verificado quando o e-mail não existe: assim o tempo de resposta
   * é o mesmo de um e-mail conhecido e não revela quais e-mails estão cadastrados.
   */
  private readonly decoyHash: Promise<string>;

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
  ) {
    this.decoyHash = passwords.hash(randomBytes(32).toString('hex'));
  }

  /** `null` para e-mail desconhecido, senha errada ou usuário desativado, sem distinguir os casos. */
  async validateCredentials(email: string, password: string): Promise<SessionUser | null> {
    const found = await this.users.findByEmailWithHash(email);
    if (!found) {
      await this.passwords.verify(await this.decoyHash, password);
      return null;
    }
    const matches = await this.passwords.verify(found.passwordHash, password);
    if (!matches || !found.user.active) return null;
    return { user: found.user, sessionVersion: found.sessionVersion };
  }
}
