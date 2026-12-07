import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeSandbox, readLog, runScript, type Sandbox } from './shell-stubs.js';

// O comando `esteira` é o que a pessoa dona do negócio digita na VPS. Como no install.sh, o docker e
// o curl são dublês (shell-stubs.ts): os testes provam quais comandos ele dispara e em que ordem.

const DUMP = 'db-20261205-030000.dump';

/** Uma instalação feita pelo install.sh: compose e .env no ESTEIRA_DIR. */
function installed(): Sandbox {
  const sb = makeSandbox();
  mkdirSync(sb.esteiraDir);
  writeFileSync(join(sb.esteiraDir, 'docker-compose.yml'), 'services: {}\n');
  writeFileSync(join(sb.esteiraDir, '.env'), 'PUBLIC_URL=https://loja.exemplo.com\n');
  return sb;
}

/** Confere que cada trecho aparece no log, e nessa ordem (a ordem das chamadas ao docker). */
function expectOrder(log: string, ...parts: string[]): void {
  let last = -1;
  for (const part of parts) {
    const at = log.indexOf(part);
    expect(at, `não achei "${part}" no log:\n${log}`).toBeGreaterThanOrEqual(0);
    expect(at, `"${part}" veio antes do trecho anterior no log:\n${log}`).toBeGreaterThan(last);
    last = at;
  }
}

describe('esteira', () => {
  it('sem instalação: explica e sai com 1', () => {
    const sb = makeSandbox();
    const res = runScript('esteira', sb, ['status']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('O Esteira 3D não está instalado nesta máquina');
    expect(res.stderr).toContain('infra/install.sh | bash -s -- https://seu-dominio.com.br');
    expect(readLog(sb)).toBe('');
  });

  it('sem argumentos ou ajuda: mostra o uso e sai com 0', () => {
    const sb = makeSandbox();
    for (const args of [[], ['ajuda']]) {
      const res = runScript('esteira', sb, args);
      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toContain('Uso: esteira <comando>');
      expect(res.stdout).toContain('restaurar [arquivo]');
      expect(res.stdout).toContain('senha <e-mail> [senha]');
    }
  });

  it('comando desconhecido: uso em stderr e saída 2', () => {
    const res = runScript('esteira', makeSandbox(), ['reiniciar']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('Comando desconhecido: reiniciar');
    expect(res.stderr).toContain('Uso: esteira <comando>');
  });

  it('status: lista os serviços, consulta saúde e primeiro acesso por dentro do container e o Caddy pela porta 80', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['status']);
    expect(res.status, res.stderr).toBe(0);
    const log = readLog(sb);
    expect(log).toContain('docker compose ps -a');
    expect(log).toMatch(/exec -T api node -e .*\/api\/v1\/health/);
    expect(log).toMatch(/curl .*Host: loja\.exemplo\.com.*127\.0\.0\.1/);
    expect(res.stdout).toContain('API: saudável');
    expect(res.stdout).toContain('Caddy: respondendo na porta 80');
    expect(res.stdout).toContain(
      'Primeiro acesso pendente: abra https://loja.exemplo.com/app com o código ABCDE-FGHJK',
    );
  });

  it('status com primeiro acesso feito não fala em código', () => {
    const res = runScript('esteira', installed(), ['status'], { STUB_SETUP_DONE: '1' });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).not.toContain('código');
  });

  it('status com a API fora do ar diz isso em vez de travar', () => {
    const res = runScript('esteira', installed(), ['status'], { STUB_API_DOWN: '1' });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('A API não respondeu');
    expect(res.stdout).not.toContain('Primeiro acesso');
  });

  it('status com o Caddy fora da porta 80 avisa', () => {
    const res = runScript('esteira', installed(), ['status'], { STUB_SITE_FAIL: '1' });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('Caddy: não respondeu na porta 80');
  });

  it('logs api: segue os logs do serviço; logs sem serviço: todos', () => {
    const sb = installed();
    expect(runScript('esteira', sb, ['logs', 'api']).status).toBe(0);
    expect(readLog(sb)).toMatch(/^docker compose logs -f --tail=200 api$/m);
    expect(runScript('esteira', sb, ['logs']).status).toBe(0);
    expect(readLog(sb)).toMatch(/^docker compose logs -f --tail=200$/m);
  });

  it('backup: roda o backup.sh e lista os arquivos', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['backup']);
    expect(res.status, res.stderr).toBe(0);
    expectOrder(readLog(sb), 'exec -T backup /backup.sh', 'exec -T backup ls -lh /data/backups');
    expect(res.stdout).toContain(DUMP);
  });

  it('restaurar sem arquivo: lista os dumps e não mexe em nada', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['restaurar']);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain(DUMP);
    expect(res.stdout).toContain('esteira restaurar db-');
    expect(readLog(sb)).not.toContain('stop api');
  });

  it('restaurar com nome que não é db-*.dump: recusa antes de parar a API', () => {
    const sb = installed();
    for (const bad of ['uploads-20261205-030000.tar.gz', '../x.dump', 'db-2026.dump']) {
      const res = runScript('esteira', sb, ['restaurar', bad]);
      expect(res.status, bad).toBe(1);
      expect(res.stderr).toContain(
        'Informe um dump do backup, por exemplo db-20261205-030000.dump',
      );
    }
    expect(readLog(sb)).not.toContain('stop api');
  });

  it('restaurar sem --sim e sem resposta: cancela com 1', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['restaurar', DUMP]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`Isso substitui o banco atual pelo dump ${DUMP}`);
    expect(res.stdout).toContain('Cancelado.');
    expect(readLog(sb)).not.toContain('restore.sh');
  });

  it('restaurar respondendo s: segue com a restauração', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['restaurar', `/data/backups/${DUMP}`], {}, 's\n');
    expect(res.status, res.stderr).toBe(0);
    expect(readLog(sb)).toContain(`/restore.sh /data/backups/${DUMP}`);
  });

  it('restaurar --sim: para a API, restaura o banco, religa a API e repõe os uploads do mesmo carimbo', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['restaurar', DUMP, '--sim'], { STUB_HAS_UPLOADS: '1' });
    expect(res.status, res.stderr).toBe(0);
    expectOrder(
      readLog(sb),
      'docker compose stop api',
      `exec -T backup /restore.sh /data/backups/${DUMP}`,
      'docker compose up -d api',
      'exec -T api tar -xzf /data/backups/uploads-20261205-030000.tar.gz -C /data/uploads',
    );
    expect(res.stdout).toContain('Restauração concluída.');
  });

  it('restaurar --sim sem tar de uploads: só o banco', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['restaurar', '--sim', DUMP]);
    expect(res.status, res.stderr).toBe(0);
    expect(readLog(sb)).toContain('/restore.sh');
    expect(readLog(sb)).not.toContain('tar -xzf');
    expect(res.stdout).toContain('só o banco foi restaurado');
  });

  it('restaurar com falha no restore: religa a API e sai com 1', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['restaurar', DUMP, '--sim'], { STUB_RESTORE_FAIL: '1' });
    expect(res.status).toBe(1);
    expect(readLog(sb)).toContain('docker compose up -d api');
    expect(readLog(sb)).not.toContain('tar -xzf');
    expect(res.stderr).toContain('A restauração falhou (veja acima). A API foi religada.');
  });

  it('senha com e-mail e senha: chama a CLI da API com a senha inteira', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['senha', 'ana@exemplo.com', 'com espaço $x']);
    expect(res.status, res.stderr).toBe(0);
    expect(readLog(sb)).toContain(
      'exec -T api node dist/cli/users.js users reset-password --email ana@exemplo.com --password com espaço $x',
    );
    // Um argumento só (o dublê anota cada um entre colchetes): sem aspas no script viraria [com] [espaço] [$x].
    expect(readLog(sb)).toContain('[--email] [ana@exemplo.com] [--password] [com espaço $x]');
  });

  it('senha sem a senha: pergunta duas vezes sem mostrar e usa a resposta', () => {
    const sb = installed();
    const res = runScript(
      'esteira',
      sb,
      ['senha', 'ana@exemplo.com'],
      {},
      'nova-senha-1\nnova-senha-1\n',
    );
    expect(res.status, res.stderr).toBe(0);
    expect(res.stderr).toContain('Nova senha:');
    expect(res.stdout + res.stderr).not.toContain('nova-senha-1');
    expect(readLog(sb)).toContain('[--password] [nova-senha-1]');
  });

  it('senha com as duas respostas diferentes: não chama a CLI', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['senha', 'ana@exemplo.com'], {}, 'uma\noutra\n');
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('As senhas não batem.');
    expect(readLog(sb)).not.toContain('reset-password');
  });

  it('senha sem e-mail: uso e saída 2', () => {
    const res = runScript('esteira', installed(), ['senha']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('Uso: esteira senha <e-mail> [senha]');
  });

  it('atualizar: baixa e roda o install.sh com o diretório da instalação', () => {
    const sb = installed();
    const res = runScript('esteira', sb, ['atualizar']);
    expect(res.status, res.stderr).toBe(0);
    expect(readLog(sb)).toMatch(/curl -fsSL .*\/infra\/install\.sh/);
    expect(res.stdout).toContain(`instalador-dublê em ${sb.esteiraDir}`);
  });
});
