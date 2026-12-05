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

    // Consulta o banco a cada requisição: desativar um usuário derruba a sessão dele na hora.
    const user = await this.users.findActiveById(userId);
    if (!user) {
      await destroySession(req);
      http.getResponse<Response>().clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      throw new UnauthorizedException('Sessão inválida');
    }
    req.user = user;
    return true;
  }
}
