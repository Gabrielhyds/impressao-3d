import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { destroySession } from '../../session/session.helpers.js';
import { SESSION_COOKIE_NAME } from '../../session/session.setup.js';
import { UsersService } from '../../users/users.service.js';
import { IS_PUBLIC } from '../decorators/public.decorator.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const http = ctx.switchToHttp();
    const req = http.getRequest<Request>();
    const userId = req.session?.userId;
    if (!userId) throw new UnauthorizedException('Não autenticado');

    // Consulta o banco a cada requisição: desativar um usuário ou redefinir a senha dele derruba
    // a sessão na hora (a versão gravada no login deixa de bater com a do banco).
    const found = await this.users.findSessionUser(userId);
    if (!found || found.sessionVersion !== (req.session.sessionVersion ?? 0)) {
      await destroySession(req);
      http.getResponse<Response>().clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      throw new UnauthorizedException('Sessão inválida');
    }
    req.user = found.user;
    return true;
  }
}
