import { type SetupInput, SetupSchema, type SetupStatus, type UserDto } from '@esteira/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { regenerateSession, saveSession } from '../session/session.helpers.js';
import { UsersService } from '../users/users.service.js';
import { SETUP_CODE_MISMATCH, codeMatches } from './setup-code.js';

/**
 * Primeiro acesso: enquanto não existe nenhum usuário, quem abrir o painel cria o administrador
 * inicial, com o código de primeiro acesso (SETUP_CODE) quando a API tem um configurado: no Docker
 * é sempre o caso, e só quem instalou o vê. Depois disso a rota só responde que não é mais
 * necessária (GET) ou 409 (POST).
 */
@Public()
@Controller('setup')
export class SetupController {
  constructor(
    private readonly users: UsersService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  async status(): Promise<SetupStatus> {
    return {
      needed: (await this.users.count()) === 0,
      codeRequired: this.env.SETUP_CODE !== undefined,
    };
  }

  /** Rota pública: leva o mesmo limite por IP do login. */
  @UseGuards(ThrottlerGuard)
  @Post()
  @HttpCode(201)
  async create(
    @Body(new ZodValidationPipe(SetupSchema)) body: SetupInput,
    @Req() req: Request,
  ): Promise<UserDto> {
    // Antes de qualquer gravação: um código errado nunca gasta a única criação possível.
    if (this.env.SETUP_CODE !== undefined && !codeMatches(body.code, this.env.SETUP_CODE)) {
      throw new UnauthorizedException(SETUP_CODE_MISMATCH);
    }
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
