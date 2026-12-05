import 'express-session';

declare module 'express-session' {
  interface SessionData {
    /** Id do usuário autenticado. Ausente em sessão anônima. */
    userId?: string;
    /** Versão de sessão do usuário no momento do login; redefinir a senha a incrementa. */
    sessionVersion?: number;
  }
}
