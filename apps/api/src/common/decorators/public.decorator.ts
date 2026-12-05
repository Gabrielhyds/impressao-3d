import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Rota acessível sem sessão (login, health). Tudo o mais exige usuário autenticado. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);
