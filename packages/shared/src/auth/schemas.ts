import { z } from 'zod';

const EMAIL_MESSAGE = 'E-mail inválido';
const PASSWORD_MESSAGE = 'A senha precisa ter entre 8 e 128 caracteres';
const NAME_MESSAGE = 'O nome precisa ter entre 2 e 80 caracteres';

/** Perfis de acesso ao painel. ADMIN gerencia usuários; OPERATOR opera o dia a dia. */
export const Role = z.enum(['ADMIN', 'OPERATOR']);
export type Role = z.infer<typeof Role>;

/** E-mail normalizado: espaços nas pontas removidos e tudo em minúsculas antes da validação. */
export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: EMAIL_MESSAGE }));

export const PasswordSchema = z
  .string()
  .min(8, { error: PASSWORD_MESSAGE })
  .max(128, { error: PASSWORD_MESSAGE });

export const NameSchema = z
  .string()
  .trim()
  .min(2, { error: NAME_MESSAGE })
  .max(80, { error: NAME_MESSAGE });

export const LoginSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const CreateUserSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
  role: Role,
});
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

/**
 * Primeiro acesso: cria o administrador inicial. O perfil não se escolhe; é sempre ADMIN. `code` é
 * o código de primeiro acesso, exigido pela API quando ela tem um configurado (sempre, no Docker).
 */
export const SetupSchema = CreateUserSchema.omit({ role: true }).extend({
  code: z.string().trim().optional(),
});
export type SetupInput = z.infer<typeof SetupSchema>;

/** Resposta de GET /setup: se ainda falta criar o primeiro administrador e se a API exige o código. */
export interface SetupStatus {
  needed: boolean;
  codeRequired: boolean;
}

/** Atualização parcial de usuário. O e-mail não muda por aqui, por isso fica de fora. */
export const UpdateUserSchema = z
  .object({
    name: NameSchema.optional(),
    role: Role.optional(),
    active: z.boolean().optional(),
    password: PasswordSchema.optional(),
  })
  .strict();
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

/** Representação pública de um usuário, como a API devolve ao painel. Nunca inclui a senha. */
export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
}
