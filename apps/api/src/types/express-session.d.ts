import 'express-session';

declare module 'express-session' {
  interface SessionData {
    /** Id do usuário autenticado. Ausente em sessão anônima. */
    userId?: string;
  }
}
