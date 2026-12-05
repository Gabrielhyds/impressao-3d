import type { UserDto } from '@esteira/shared';

declare global {
  namespace Express {
    interface Request {
      /** Usuário autenticado, definido pelo AuthGuard. */
      user?: UserDto;
    }
  }
}

export {};
