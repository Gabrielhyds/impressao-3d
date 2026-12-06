import { type SetupInput, SetupSchema, type SetupStatus, type UserDto } from '@esteira/shared';
import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { regenerateSession, saveSession } from '../session/session.helpers.js';
import { UsersService } from '../users/users.service.js';

/**
 * Primeiro acesso: enquanto não existe nenhum usuário, quem abrir o painel cria o administrador
 * inicial. Depois disso a rota só responde que não é mais necessária (GET) ou 409 (POST).
 */
@Public()
@Controller('setup')
export class SetupController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async status(): Promise<SetupStatus> {
    return { needed: (await this.users.count()) === 0 };
  }

  /** Rota pública: leva o mesmo limite por IP do login. */
  @UseGuards(ThrottlerGuard)
  @Post()
  @HttpCode(201)
  async create(
    @Body(new ZodValidationPipe(SetupSchema)) body: SetupInput,
    @Req() req: Request,
  ): Promise<UserDto> {
    const user = await this.users.createFirstAdmin(body);
    // Já entra logado, como no login: sessão nova, com a versão atual do usuário.
    const session = await this.users.findSessionUser(user.id);
    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.sessionVersion = session?.sessionVersion ?? 0;
    await saveSession(req);
    return user;
  }
}
