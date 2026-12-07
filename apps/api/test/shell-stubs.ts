import { type SpawnSyncReturns, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Dublês de `docker`, `curl` e `id` para testar os scripts da VPS (infra/install.sh e infra/esteira)
 * sem daemon: cada chamada é anotada em STUB_LOG e respondida com o mínimo que os scripts esperam.
 * Variáveis STUB_* no ambiente do teste ligam os modos de falha.
 */
export interface StubOptions {
  /** `docker compose version` responde (Docker com Compose v2). Padrão true. */
  composeOk?: boolean;
  /** Há um `docker` no PATH. false = máquina sem Docker. Padrão true. */
  withDocker?: boolean;
  /** O que `id -u` devolve. Sem valor, o `id` real. */
  uid?: number;
}

export interface Sandbox {
  /** Raiz temporária; é também o HOME. */
  dir: string;
  /** Diretório dos dublês, primeiro no PATH. */
  bin: string;
  /** STUB_LOG: uma linha por chamada a docker/curl. */
  log: string;
  /** ESTEIRA_DIR. */
  esteiraDir: string;
  /** ESTEIRA_BIN_DIR: onde o install.sh grava o comando esteira. */
  binDir: string;
  /** Dublê de docker guardado fora do bin; o instalador falso (get.docker.com) o copia para lá. */
  dockerStub: string;
}

const dockerStubScript = (composeOk: boolean): string => `#!/bin/sh
echo "docker $*" >> "$STUB_LOG"
# Cada argumento entre colchetes: "$*" junta tudo com espaço e não mostraria uma senha quebrada em três.
case "$*" in *reset-password*) { printf 'argv:'; printf ' [%s]' "$@"; echo; } >> "$STUB_LOG" ;; esac
case "$*" in
  "compose version"*) exit ${composeOk ? 0 : 1} ;;
  "compose pull"*) if [ -n "$STUB_PULL_FAIL" ]; then echo "Error response from daemon: denied" >&2; exit 1; fi ;;
  "compose ps -q api"*) echo abc ;;
  "compose ps"*) echo "NAME  STATUS" ;;
  "inspect "*) echo healthy ;;
  "image prune"*) if [ -n "$STUB_PRUNE_FAIL" ]; then exit 1; fi ;;
  *"cat /run/esteira/setup_code"*) echo ABCDE-FGHJK ;;
  *"/api/v1/setup"*)
    if [ -n "$STUB_API_DOWN" ]; then exit 1; fi
    if [ -n "$STUB_SETUP_DONE" ]; then echo '{"needed":false,"codeRequired":true}'; else echo '{"needed":true,"codeRequired":true}'; fi ;;
  *"/api/v1/health"*) if [ -n "$STUB_API_DOWN" ]; then exit 1; fi; echo '{"status":"ok"}' ;;
  *"ls -lh /data/backups"*) echo "db-20261205-030000.dump"; echo "uploads-20261205-030000.tar.gz" ;;
  *"/restore.sh"*) if [ -n "$STUB_RESTORE_FAIL" ]; then exit 1; fi ;;
  *"test -f /data/backups/uploads-"*) if [ -z "$STUB_HAS_UPLOADS" ]; then exit 1; fi ;;
esac
exit 0
`;

const curlStubScript = `#!/bin/sh
echo "curl $*" >> "$STUB_LOG"
args="$*"
case "$args" in
  *get.docker.com*)
    if [ -z "$STUB_GET_DOCKER_NOOP" ]; then echo "cp \\"$STUB_DOCKER_SRC\\" \\"$STUB_BIN/docker\\" && chmod 755 \\"$STUB_BIN/docker\\""; fi
    exit 0 ;;
  *infra/install.sh*) echo 'echo "instalador-dublê em $ESTEIRA_DIR"'; exit 0 ;;
  *docker-compose.yml*) if [ -n "$STUB_DOWNLOAD_FAIL" ]; then exit 22; fi ;;
  */api/v1/health*) if [ -n "$STUB_SITE_FAIL" ]; then exit 22; fi ;;
esac
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift; fi
  shift
done
if [ -n "$out" ]; then
  case "$args" in
    *infra/esteira*) printf '#!/bin/sh\\necho esteira-dublê\\n' > "$out" ;;
    *) printf 'services: {}\\n' > "$out" ;;
  esac
fi
exit 0
`;

const idStubScript = (uid: number): string => `#!/bin/sh
if [ "$1" = "-u" ]; then echo ${uid}; exit 0; fi
exec /usr/bin/id "$@"
`;

// PATH de sistema sem `docker`: a máquina de testes pode ter o CLI real instalado, e o cenário
// "sem Docker" precisa que `command -v docker` falhe. Criado uma vez por arquivo de teste.
let systemBin: string | undefined;
function systemBinDir(): string {
  if (systemBin) return systemBin;
  systemBin = mkdtempSync(join(tmpdir(), 'esteira-sysbin-'));
  for (const dir of ['/usr/bin', '/bin']) {
    for (const name of readdirSync(dir)) {
      if (name === 'docker' || name === 'docker-compose') continue;
      try {
        symlinkSync(join(dir, name), join(systemBin, name));
      } catch {
        // mesmo nome em /bin e /usr/bin (usr unificado): o primeiro vale
      }
    }
  }
  return systemBin;
}

export function makeSandbox({
  composeOk = true,
  withDocker = true,
  uid,
}: StubOptions = {}): Sandbox {
  const dir = mkdtempSync(join(tmpdir(), 'esteira-shell-'));
  const bin = join(dir, 'bin');
  const binDir = join(dir, 'usrbin');
  mkdirSync(bin);
  const dockerStub = join(dir, 'docker-stub.sh');
  writeFileSync(dockerStub, dockerStubScript(composeOk), { mode: 0o755 });
  if (withDocker) writeFileSync(join(bin, 'docker'), dockerStubScript(composeOk), { mode: 0o755 });
  writeFileSync(join(bin, 'curl'), curlStubScript, { mode: 0o755 });
  if (uid !== undefined) writeFileSync(join(bin, 'id'), idStubScript(uid), { mode: 0o755 });
  return {
    dir,
    bin,
    log: join(dir, 'calls.log'),
    esteiraDir: join(dir, 'esteira'),
    binDir,
    dockerStub,
  };
}

/** Roda `bash infra/<script>` com os dublês na frente do PATH. `input` é a entrada padrão (vazia por padrão). */
export function runScript(
  script: 'install.sh' | 'esteira',
  sb: Sandbox,
  args: string[] = [],
  extraEnv: Record<string, string> = {},
  input = '',
): SpawnSyncReturns<string> {
  const path = fileURLToPath(new URL(`../../../infra/${script}`, import.meta.url));
  return spawnSync('bash', [path, ...args], {
    encoding: 'utf8',
    input,
    env: {
      PATH: `${sb.bin}:${systemBinDir()}`,
      HOME: sb.dir,
      ESTEIRA_DIR: sb.esteiraDir,
      ESTEIRA_BIN_DIR: sb.binDir,
      STUB_LOG: sb.log,
      STUB_BIN: sb.bin,
      STUB_DOCKER_SRC: sb.dockerStub,
      ...extraEnv,
    },
  });
}

/** Vazio quando nenhum dublê foi chamado (o script parou antes). */
export const readLog = (sb: Sandbox): string =>
  existsSync(sb.log) ? readFileSync(sb.log, 'utf8') : '';
export const readEnvFile = (sb: Sandbox): string =>
  readFileSync(join(sb.esteiraDir, '.env'), 'utf8');
