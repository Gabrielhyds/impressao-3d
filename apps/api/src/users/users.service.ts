import type { CreateUserInput, SetupInput, UpdateUserInput, UserDto } from '@esteira/shared';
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
const SERIALIZATION_FAILURE = 'P2034';
const FIRST_ADMIN_EXISTS = 'O primeiro administrador já foi criado';

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/** O que uma sessão precisa saber do usuário: o DTO público e a versão que valida a sessão. */
export interface SessionUser {
  user: UserDto;
  sessionVersion: number;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  /** `null` tanto para id desconhecido quanto para usuário desativado. */
  async findSessionUser(id: string): Promise<SessionUser | null> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user?.active ? { user: this.toDto(user), sessionVersion: user.sessionVersion } : null;
  }

  async findByEmailWithHash(
    email: string,
  ): Promise<(SessionUser & { passwordHash: string }) | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return null;
    return {
      user: this.toDto(user),
      sessionVersion: user.sessionVersion,
      passwordHash: user.passwordHash,
    };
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

  /**
   * Primeiro acesso: cria o administrador inicial só enquanto não existe nenhum usuário.
   * Transação serializável, para dois pedidos simultâneos não criarem dois administradores. Se o
   * Postgres abortar um deles por conflito, a repetição já encontra o outro na contagem (409).
   */
  async createFirstAdmin(input: SetupInput): Promise<UserDto> {
    const passwordHash = await this.passwords.hash(input.password);
    const data = { name: input.name, email: input.email, passwordHash, role: 'ADMIN' as const };
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const user = await this.prisma.$transaction(
          async (tx) => {
            if ((await tx.user.count()) > 0) throw new ConflictException(FIRST_ADMIN_EXISTS);
            return tx.user.create({ data });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
        return this.toDto(user);
      } catch (error) {
        if (isPrismaError(error, SERIALIZATION_FAILURE) && attempt === 1) continue;
        if (isPrismaError(error, SERIALIZATION_FAILURE) || isPrismaError(error, UNIQUE_VIOLATION)) {
          throw new ConflictException(FIRST_ADMIN_EXISTS);
        }
        throw error;
      }
    }
    throw new Error('inalcançável: a segunda tentativa sempre devolve ou lança');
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
    if (input.password !== undefined) {
      data.passwordHash = await this.passwords.hash(input.password);
      // Senha nova invalida toda sessão aberta: quem redefine a senha espera derrubar quem estiver dentro.
      data.sessionVersion = { increment: 1 };
    }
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
