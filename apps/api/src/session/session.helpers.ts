import type { Request } from 'express';

type Callback = (err?: unknown) => void;
const promisify = (run: (cb: Callback) => void): Promise<void> =>
  new Promise((resolve, reject) => run((err) => (err ? reject(err) : resolve())));

/** Troca o id da sessão (contra fixação de sessão); os dados antigos são descartados. */
export const regenerateSession = (req: Request): Promise<void> =>
  promisify((cb) => req.session.regenerate(cb));

export const saveSession = (req: Request): Promise<void> => promisify((cb) => req.session.save(cb));

export const destroySession = (req: Request): Promise<void> =>
  promisify((cb) => req.session.destroy(cb));
