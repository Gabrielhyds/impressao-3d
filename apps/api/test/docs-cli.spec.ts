import { readFileSync } from 'node:fs';

// O CLI é o caminho de recuperação quando ninguém consegue entrar no painel: cada chamada escrita
// nos documentos tem que ser uma que o CLI aceita (`users <comando> ...`).
const CLI_COMMANDS = ['create-admin', 'reset-password'];
const DOCS = ['README.md', 'CONTRIBUTING.md', 'docs/operacao.md', 'docs/instalacao-vps.md'];

const invocations = DOCS.flatMap((doc) => {
  const text = readFileSync(new URL(`../../../${doc}`, import.meta.url), 'utf8');
  return [...text.matchAll(/(?:dist\/cli\/users\.js|--filter api cli)\s+(\S+)(?:\s+(\S+))?/g)].map(
    (match) => ({ doc, domain: match[1], command: match[2] }),
  );
});

describe('documentação: comandos do CLI de usuários', () => {
  it('há comandos documentados', () => {
    expect(invocations.length).toBeGreaterThan(0);
  });

  it.each(invocations)('$doc: `$domain $command` é um comando do CLI', ({ domain, command }) => {
    expect(domain).toBe('users');
    expect(CLI_COMMANDS).toContain(command);
  });
});
