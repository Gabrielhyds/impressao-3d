import { type LoginInput, LoginSchema, type UserDto } from '@esteira/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { destroySession, regenerateSession, saveSession } from '../session/session.helpers.js';
import { SESSION_COOKIE_NAME } from '../session/session.setup.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Limitado por IP (LOGIN_RATE_LIMIT tentativas por LOGIN_RATE_TTL_MS). */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(LoginSchema)) body: LoginInput,
    @Req() req: Request,
  ): Promise<UserDto> {
    const found = await this.auth.validateCredentials(body.email, body.password);
    if (!found) throw new UnauthorizedException('E-mail ou senha inválidos');
    await regenerateSession(req);
    req.session.userId = found.user.id;
    req.session.sessionVersion = found.sessionVersion;
    await saveSession(req);
    return found.user;
  }

  /** Público e idempotente: um cookie velho ou ausente também recebe 204. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  }

  @Get('me')
  me(@CurrentUser() user: UserDto): UserDto {
    return user;
  }
}
