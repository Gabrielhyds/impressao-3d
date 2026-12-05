import type { UserDto } from '@esteira/shared';
import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** `null` tanto para id desconhecido quanto para usuário desativado. */
  async findActiveById(id: string): Promise<UserDto | null> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user?.active ? this.toDto(user) : null;
  }

  async findByEmailWithHash(
    email: string,
  ): Promise<{ user: UserDto; passwordHash: string } | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    return user ? { user: this.toDto(user), passwordHash: user.passwordHash } : null;
  }

  /** Representação pública: nunca leva o hash da senha. */
  toDto(user: User): UserDto {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      active: user.active,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
