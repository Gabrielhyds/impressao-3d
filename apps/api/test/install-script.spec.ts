import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeSandbox, readEnvFile, readLog, runScript } from './shell-stubs.js';

// O install.sh roda numa VPS que só tem Docker. Aqui o docker e o curl são dublês (shell-stubs.ts)
// que anotam o que o script pediu, para provar o fluxo sem daemon.

describe('install.sh', () => {
  it('primeira instalação: baixa o compose, grava PUBLIC_URL e sobe tudo', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status, res.stderr).toBe(0);
    expect(readFileSync(join(sb.esteiraDir, 'docker-compose.yml'), 'utf8')).toBe('services: {}\n');
    expect(readEnvFile(sb)).toBe('PUBLIC_URL=https://loja.exemplo.com\n');
    expect(readLog(sb)).toContain('compose pull');
    expect(readLog(sb)).toContain('compose up -d --remove-orphans');
    expect(readLog(sb)).toMatch(/docker inspect .*abc/);
    expect(res.stdout).toContain('Pronto. Abra https://loja.exemplo.com/app');
  });

  it('rodar de novo sem argumento mantém o .env e só atualiza', () => {
    const sb = makeSandbox();
    mkdirSync(sb.esteiraDir);
    const before = 'PUBLIC_URL=https://loja.exemplo.com\nTZ=America/Recife\n';
    writeFileSync(join(sb.esteiraDir, '.env'), before);
    const res = runScript('install.sh', sb);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnvFile(sb)).toBe(before);
    expect(readLog(sb)).toContain('compose up -d --remove-orphans');
    expect(res.stdout).toContain('Atualizado. O sistema está em https://loja.exemplo.com.');
  });

  it('rodar de novo com outro endereço troca só a linha PUBLIC_URL', () => {
    const sb = makeSandbox();
    mkdirSync(sb.esteiraDir);
    writeFileSync(join(sb.esteiraDir, '.env'), 'TZ=America/Recife\nPUBLIC_URL=http://localhost\n');
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com/']);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnvFile(sb)).toBe('TZ=America/Recife\nPUBLIC_URL=https://loja.exemplo.com\n');
  });

  it('sem argumento e sem .env usa http://localhost', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnvFile(sb)).toBe('PUBLIC_URL=http://localhost\n');
    expect(res.stdout).toContain('Pronto. Abra http://localhost/app');
  });

  it('ESTEIRA_TAG definida vai para o .env', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], {
      ESTEIRA_TAG: 'sha-abc1234',
    });
    expect(res.status, res.stderr).toBe(0);
    expect(readEnvFile(sb)).toBe('PUBLIC_URL=https://loja.exemplo.com\nESTEIRA_TAG=sha-abc1234\n');
  });

  it('argumento inválido sai com 1 e mostra o uso', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['loja.exemplo.com']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Uso: install.sh https://seu-dominio.com.br');
    expect(existsSync(sb.esteiraDir)).toBe(false);
  });

  it('Docker antigo sem compose: explica o plugin e sai com 1', () => {
    const sb = makeSandbox({ composeOk: false });
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Este Docker é antigo, sem docker compose');
    expect(res.stderr).toContain('docker-compose-plugin');
    expect(readLog(sb)).not.toContain('get.docker.com');
  });

  it('sem Docker e como root: instala pelo get.docker.com e segue a instalação', () => {
    const sb = makeSandbox({ withDocker: false, uid: 0 });
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('Instalando o Docker pelo instalador oficial');
    const log = readLog(sb);
    expect(log).toMatch(/curl -fsSL https:\/\/get\.docker\.com/);
    expect(log.indexOf('compose up')).toBeGreaterThan(log.indexOf('get.docker.com'));
    expect(res.stdout).toContain('Pronto.');
  });

  it('sem Docker e sem root: explica e sai com 1 sem instalar nada', () => {
    const sb = makeSandbox({ withDocker: false, uid: 1000 });
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('só o root pode instalá-lo');
    expect(readLog(sb)).not.toContain('get.docker.com');
  });

  it('instalador do Docker roda mas o compose não aparece: sai com 1', () => {
    const sb = makeSandbox({ withDocker: false, uid: 0 });
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], {
      STUB_GET_DOCKER_NOOP: '1',
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('O Docker foi instalado, mas docker compose não respondeu');
  });

  it('aceita http://IP para instalação sem domínio', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['http://203.0.113.10']);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnvFile(sb)).toBe('PUBLIC_URL=http://203.0.113.10\n');
    expect(res.stdout).toContain('Pronto. Abra http://203.0.113.10/app');
  });

  it('recusa endereço com caminho, porta ou query: o Caddy não serviria o site', () => {
    for (const bad of [
      'https://loja.exemplo.com/app',
      'https://loja.exemplo.com:8443',
      'https://loja.exemplo.com?x=1',
    ]) {
      const sb = makeSandbox();
      const res = runScript('install.sh', sb, [bad]);
      expect(res.status, bad).toBe(1);
      expect(res.stderr, bad).toContain('Uso: install.sh https://seu-dominio.com.br');
      expect(res.stderr, bad).toContain('sem /caminho');
      expect(existsSync(sb.esteiraDir), bad).toBe(false);
    }
  });

  it('no final confere o site pela porta 80 do Caddy, com o Host do endereço', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status, res.stderr).toBe(0);
    expect(readLog(sb)).toMatch(/curl .*Host: loja\.exemplo\.com.*127\.0\.0\.1\/api\/v1\/health/);
  });

  it('se a porta 80 não responde pelo Esteira, avisa e sai com 1 em vez de dizer Pronto', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_SITE_FAIL: '1' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('porta 80');
    expect(res.stdout).not.toContain('Pronto');
  });

  it('reconhece a instalação antiga (clone da fase 0) e não mexe em nada', () => {
    const sb = makeSandbox();
    mkdirSync(join(sb.esteiraDir, '.git'), { recursive: true });
    mkdirSync(join(sb.esteiraDir, 'infra'), { recursive: true });
    writeFileSync(join(sb.esteiraDir, 'infra', 'docker-compose.yml'), 'services: {}\n');
    writeFileSync(join(sb.esteiraDir, '.env'), 'POSTGRES_PASSWORD=antiga\n');
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('instalação antiga');
    expect(res.stderr).toContain('docs/instalacao-vps.md');
    expect(readEnvFile(sb)).toBe('POSTGRES_PASSWORD=antiga\n');
    expect(existsSync(join(sb.esteiraDir, 'docker-compose.yml'))).toBe(false);
  });

  it('falha ao baixar o compose: explica em português e sai com 1', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], {
      STUB_DOWNLOAD_FAIL: '1',
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Não consegui baixar o docker-compose.yml');
    expect(readLog(sb)).not.toContain('compose pull');
  });

  it('falha ao baixar as imagens: aponta a causa provável (imagens ainda privadas)', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_PULL_FAIL: '1' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Não consegui baixar as imagens');
    expect(res.stderr).toContain('públicas');
    expect(readLog(sb)).not.toContain('compose up');
  });

  it('depois de confirmar o site, apaga as imagens antigas só das nossas (prune com filtro)', () => {
    const sb = makeSandbox();
    expect(runScript('install.sh', sb, ['https://loja.exemplo.com']).status).toBe(0);
    const log = readLog(sb);
    expect(log).toMatch(
      /docker image prune -f --filter label=org\.opencontainers\.image\.source=https:\/\/github\.com\/Gabrielhyds\/impressao-3d/,
    );
    expect(log.indexOf('image prune')).toBeGreaterThan(log.indexOf('compose up'));
  });

  it('se o prune falhar, só avisa e termina com 0', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_PRUNE_FAIL: '1' });
    expect(res.status).toBe(0);
    expect(res.stderr).toContain('Aviso: não consegui apagar as imagens antigas');
    expect(res.stdout).toContain('Pronto.');
  });

  it('primeira instalação imprime o código de primeiro acesso lido do container', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain(
      'Pronto. Abra https://loja.exemplo.com/app e use o código de primeiro acesso: ABCDE-FGHJK',
    );
    expect(readLog(sb)).toMatch(/docker compose exec -T api node -e .*\/api\/v1\/setup/);
  });

  it('atualização com o primeiro acesso já feito não mostra código', () => {
    const sb = makeSandbox();
    runScript('install.sh', sb, ['https://loja.exemplo.com']);
    const res = runScript('install.sh', sb, [], { STUB_SETUP_DONE: '1' });
    expect(res.stdout).toContain('Atualizado.');
    expect(res.stdout).not.toContain('código');
  });

  it('atualização com o primeiro acesso pendente lembra o código', () => {
    const sb = makeSandbox();
    runScript('install.sh', sb, ['https://loja.exemplo.com']);
    const res = runScript('install.sh', sb);
    expect(res.stdout).toContain('Atualizado.');
    expect(res.stdout).toContain('código de primeiro acesso: ABCDE-FGHJK');
  });

  it('se a consulta ao primeiro acesso falhar, aponta para esteira status', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_API_DOWN: '1' });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain('Para ver o código de primeiro acesso: esteira status');
  });

  it('instala o comando esteira em ESTEIRA_BIN_DIR, executável, e diz como operar', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
    expect(res.status, res.stderr).toBe(0);
    const cli = join(sb.binDir, 'esteira');
    expect(readFileSync(cli, 'utf8')).toContain('esteira-dublê');
    expect(statSync(cli).mode & 0o111).not.toBe(0);
    expect(res.stdout).toContain(
      'Para operar: esteira status | logs | backup | restaurar | atualizar | senha',
    );
    expect(res.stdout).not.toContain('O comando esteira ficou em');
  });

  it('sem poder escrever no diretório de comandos, deixa o esteira ao lado do compose e avisa', () => {
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], {
      ESTEIRA_BIN_DIR: '/dev/null/bin',
    });
    expect(res.status, res.stderr).toBe(0);
    const cli = join(sb.esteiraDir, 'esteira');
    expect(existsSync(cli)).toBe(true);
    expect(statSync(cli).mode & 0o111).not.toBe(0);
    expect(res.stdout).toContain(
      `O comando esteira ficou em ${cli} (sem permissão em /dev/null/bin).`,
    );
    expect(res.stdout).toContain(
      `Para operar: ${cli} status | logs | backup | restaurar | atualizar | senha`,
    );
  });

  it('ESTEIRA_DIR explícito sem permissão de escrita: falha e não cria outra instalação em ~/esteira', () => {
    // É o caso do `esteira atualizar` sem root: cair em ~/esteira criaria uma segunda instalação
    // que o `up -d` (mesmo projeto do compose) aplicaria por cima da de verdade, com localhost.
    const sb = makeSandbox();
    const res = runScript('install.sh', sb, [], { ESTEIRA_DIR: '/dev/null/x' });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Sem permissão para escrever em /dev/null/x');
    expect(res.stderr).toContain('sudo esteira atualizar');
    expect(readLog(sb)).not.toContain('compose pull');
    expect(existsSync(join(sb.dir, 'esteira'))).toBe(false);
  });
});
