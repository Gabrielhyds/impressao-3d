import {
  type CreateUserInput,
  CreateUserSchema,
  type UpdateUserInput,
  UpdateUserSchema,
  type UserDto,
} from '@esteira/shared';
import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { UsersService } from './users.service.js';

/** Só ADMIN gerencia usuários. */
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(): Promise<UserDto[]> {
    return this.users.list();
  }

  @Post()
  create(@Body(new ZodValidationPipe(CreateUserSchema)) body: CreateUserInput): Promise<UserDto> {
    return this.users.create(body);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateUserSchema)) body: UpdateUserInput,
    @CurrentUser() actor: UserDto,
    @Req() req: Request,
  ): Promise<UserDto> {
    const user = await this.users.update(id, body, actor);
    // Quem troca a própria senha continua logado neste aparelho; os outros aparelhos caem.
    if (id === actor.id && body.password !== undefined) {
      const current = await this.users.findSessionUser(id);
      if (current) req.session.sessionVersion = current.sessionVersion;
    }
    return user;
  }
}
