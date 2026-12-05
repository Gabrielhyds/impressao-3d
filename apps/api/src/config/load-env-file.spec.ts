import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findEnvFile, loadEnvFile } from './load-env-file.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'esteira-env-'));

describe('loadEnvFile', () => {
  const portBefore = process.env.PORT;
  afterEach(() => {
    process.env.PORT = portBefore;
    delete process.env.FOO_TESTE;
  });

  it('ignora arquivo inexistente', () => {
    expect(() => loadEnvFile('/nao/existe.env')).not.toThrow();
  });
  it('carrega o arquivo sem sobrescrever variáveis já definidas', () => {
    const file = join(tmp(), '.env');
    writeFileSync(file, 'FOO_TESTE=1\nPORT=4000\n');
    process.env.PORT = '3001';
    loadEnvFile(file);
    expect(process.env.FOO_TESTE).toBe('1');
    expect(process.env.PORT).toBe('3001');
  });
});

describe('findEnvFile', () => {
  it('sobe do diretório atual até a raiz do workspace procurando o .env', () => {
    const root = tmp();
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
    writeFileSync(join(root, '.env'), 'FOO_RAIZ=1\n');
    mkdirSync(join(root, 'apps', 'api'), { recursive: true });
    expect(findEnvFile(join(root, 'apps', 'api'))).toBe(join(root, '.env'));
  });
  it('não passa da raiz do workspace e devolve undefined quando não há .env', () => {
    const outer = tmp();
    writeFileSync(join(outer, '.env'), 'FORA=1\n');
    const root = join(outer, 'repo');
    mkdirSync(join(root, 'apps', 'api'), { recursive: true });
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
    expect(findEnvFile(join(root, 'apps', 'api'))).toBeUndefined();
  });
});
