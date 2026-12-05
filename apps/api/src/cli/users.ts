import { parseArgs } from 'node:util';
import { CreateUserSchema, LoginSchema } from '@esteira/shared';
import { Prisma, PrismaClient } from '@prisma/client';
import { PasswordService } from '../auth/password.service.js';
import { loadEnv } from '../config/env.js';
import { loadEnvFile } from '../config/load-env-file.js';

// Ferramenta de linha de comando para quando ninguém consegue entrar no painel.
// Fala direto com o banco, sem subir a aplicação.
//   pnpm --filter api cli users create-admin --email <e-mail> --name <nome> --password <senha>
//   pnpm --filter api cli users reset-password --email <e-mail> --password <senha>
// Em produção: docker compose exec api node dist/cli/users.js users <comando> ...

const USAGE = `Uso:
  users create-admin --email <e-mail> --name <nome> --password <senha>
  users reset-password --email <e-mail> --password <senha>`;

class CliError extends Error {}

function formatIssues(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues.map((issue) => `--${String(issue.path[0])}: ${issue.message}`).join('\n');
}

async function createAdmin(prisma: PrismaClient, values: Record<string, string | undefined>) {
  const parsed = CreateUserSchema.safeParse({ ...values, role: 'ADMIN' });
  if (!parsed.success) throw new CliError(formatIssues(parsed.error.issues));
  const passwordHash = await new PasswordService().hash(parsed.data.password);
  try {
    await prisma.user.create({
      data: { name: parsed.data.name, email: parsed.data.email, passwordHash, role: 'ADMIN' },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new CliError('Já existe um usuário com este e-mail');
    }
    throw error;
  }
  console.log(`Administrador criado: ${parsed.data.email}`);
}

async function resetPassword(prisma: PrismaClient, values: Record<string, string | undefined>) {
  const parsed = LoginSchema.safeParse(values);
  if (!parsed.success) throw new CliError(formatIssues(parsed.error.issues));
  const passwordHash = await new PasswordService().hash(parsed.data.password);
  try {
    // Senha nova invalida toda sessão aberta, como no painel.
    await prisma.user.update({
      where: { email: parsed.data.email },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw new CliError('Usuário não encontrado');
    }
    throw error;
  }
  console.log(`Senha redefinida: ${parsed.data.email}`);
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      password: { type: 'string' },
    },
  });
  const [domain, command] = positionals;
  if (domain !== 'users' || !command) throw new CliError(USAGE);

  loadEnvFile();
  const env = loadEnv();
  const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
  try {
    if (command === 'create-admin') await createAdmin(prisma, values);
    else if (command === 'reset-password') await resetPassword(prisma, values);
    else throw new CliError(`Comando desconhecido: ${command}\n${USAGE}`);
  } finally {
    await prisma.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof CliError || error instanceof Error ? error.message : error);
  process.exit(1);
}
