import type { UserDto } from '@esteira/shared';
import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

/** Usuário autenticado, posto em `req.user` pelo AuthGuard. */
export const CurrentUser = createParamDecorator((data: unknown, ctx: ExecutionContext): UserDto => {
  const user = ctx.switchToHttp().getRequest<Request>().user;
  if (!user) throw new UnauthorizedException('Não autenticado');
  return user;
});
