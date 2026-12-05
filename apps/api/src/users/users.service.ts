import type { CreateUserInput, UpdateUserInput, UserDto } from '@esteira/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import { PasswordService } from '../auth/password.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const UNIQUE_VIOLATION = 'P2002';
const RECORD_NOT_FOUND = 'P2025';

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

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

  async list(): Promise<UserDto[]> {
    const users = await this.prisma.user.findMany({ orderBy: { name: 'asc' } });
    return users.map((user) => this.toDto(user));
  }

  count(): Promise<number> {
    return this.prisma.user.count();
  }

  async create(input: CreateUserInput): Promise<UserDto> {
    const passwordHash = await this.passwords.hash(input.password);
    try {
      const user = await this.prisma.user.create({
        data: { name: input.name, email: input.email, passwordHash, role: input.role },
      });
      return this.toDto(user);
    } catch (error) {
      if (isPrismaError(error, UNIQUE_VIOLATION)) {
        throw new ConflictException('Já existe um usuário com este e-mail');
      }
      throw error;
    }
  }

  /** `actor` é quem está editando: ninguém desativa a própria conta. */
  async update(id: string, input: UpdateUserInput, actor: UserDto): Promise<UserDto> {
    if (input.active === false && id === actor.id) {
      throw new BadRequestException('Você não pode desativar o próprio usuário');
    }
    const data: Prisma.UserUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.role !== undefined) data.role = input.role;
    if (input.active !== undefined) data.active = input.active;
    if (input.password !== undefined) data.passwordHash = await this.passwords.hash(input.password);
    try {
      const user = await this.prisma.user.update({ where: { id }, data });
      return this.toDto(user);
    } catch (error) {
      if (isPrismaError(error, RECORD_NOT_FOUND)) {
        throw new NotFoundException('Usuário não encontrado');
      }
      throw error;
    }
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
