# Operação sem surpresas — design

**Data:** 2026-12-07. **Estado:** os quatro itens foram escolhidos pelo dono em conversa, a partir
de uma lista de melhorias; as escolhas de como fazer são do construtor e estão registradas aqui.

## Intenção

Depois da instalação com um comando (PR #4), a VPS vai ficar meses ligada nas mãos de alguém que
não quer aprender Docker. Quatro coisas evitam problemas reais nesse cenário: o disco não pode
encher sozinho; operar o dia a dia não pode exigir decorar `docker compose ...`; ninguém além do
dono pode criar o primeiro administrador; e numa VPS zerada o comando de instalação tem de ser um
só, mesmo sem Docker.

## Objetivos

1. **Disco que não enche.** Logs dos containers com tamanho máximo; imagens antigas apagadas
   depois de cada atualização.
2. **Comando `esteira` na VPS.** `esteira status | logs | backup | restaurar | atualizar | senha`,
   instalado pelo próprio `install.sh` e atualizado junto com o sistema.
3. **Código de primeiro acesso.** A tela de primeiro acesso exige um código que só quem instalou
   vê (no final do comando de instalação e em `esteira status`).
4. **Docker pelo script.** Numa máquina sem Docker, o `install.sh` roda o instalador oficial e
   segue.

## Não objetivos

- Atualização automática do sistema (continua sendo rodar o comando ou `esteira atualizar`).
- Rotação de logs do host (journald, logrotate) e logs de acesso do Caddy (não há).
- Imagens para ARM; link de primeiro acesso com o código embutido na URL.
- Reescrever o `esteira` em outra linguagem: é um script bash ao lado do `install.sh`.

## Anti-objetivos

- O código de primeiro acesso não pode mudar a cada reinício nem exigir ler logs.
- Uma instalação feita antes desta mudança não pode deixar de subir depois de atualizar: o
  `secrets.env` antigo (sem código) tem de continuar válido.
- `esteira restaurar` não pode substituir o banco sem avisar.
- O `docker image prune` não pode apagar imagens de outros projetos da mesma máquina.

## Restrições

- Mesmas da instalação com um comando: só Docker na VPS, imagens no GHCR, `PUBLIC_URL` como única
  variável obrigatória, tudo que o dono vê em pt-BR, identificadores em inglês, nenhum segredo no
  repositório.
- Os scripts de shell (`install.sh`, `esteira`) são testados como hoje: com `docker` e `curl`
  dublados, sem daemon, nos testes unitários da API.
- O CI continua provando o caminho inteiro pelo compose de produção.

## Abordagens consideradas

**Disco.** (a) `logging` por serviço no compose, com `json-file` limitado. (b) `daemon.json` na VPS
com o padrão global. A (b) mexe no Docker do host inteiro e exige reiniciar o daemon; a (a) viaja
com o compose e vale em qualquer máquina. **Escolhida: (a).** Para as imagens antigas,
`docker image prune -f` (só as sem tag, que é o que sobra depois de um `pull` de `latest`) em vez de
`prune -a`, que apagaria imagens de outros projetos parados.

**Comando `esteira`.** (a) Script bash baixado pelo `install.sh` para `/usr/local/bin`. (b) Um CLI
dentro da imagem da API (`docker compose exec api ...`): não consegue operar o próprio compose
(subir, parar, atualizar). (c) Aliases no `.bashrc`: somem com outro usuário ou shell.
**Escolhida: (a).**

**Código de primeiro acesso.** (a) O serviço `init` gera o código junto com os outros segredos, no
volume `config`; a API o lê do `secrets.env`; o `install.sh` o imprime lendo o arquivo pelo container
da API. (b) A API gera um código a cada subida e o escreve no log: muda a cada reinício e obriga a
ler logs. (c) Token de uso único numa URL impressa pelo script: a mesma coisa que (a) com o segredo
exposto no histórico do navegador. **Escolhida: (a).**

**Docker pelo script.** (a) Rodar o instalador oficial (`get.docker.com`) quando não há `docker`.
(b) `apt-get install docker.io`: pacote do Ubuntu, sem o plugin `docker compose` nas versões LTS
mais usadas. **Escolhida: (a).**

## Decisões

### 1. Disco

- `infra/docker-compose.yml` ganha uma âncora `x-logging` (`driver: json-file`, `max-size: 10m`,
  `max-file: 3`) e cada um dos sete serviços recebe `logging: *logging`. Teto: 30 MB por serviço.
- `install.sh`, depois de confirmar o site no ar, roda `docker image prune -f` filtrado pelo rótulo
  que o CI põe nas nossas imagens (`label=org.opencontainers.image.source=https://github.com/Gabrielhyds/impressao-3d`):
  só as nossas imagens sem tag somem; as de outros projetos ficam. Falha aí só avisa
  (`Aviso: não consegui apagar as imagens antigas`), nunca derruba a instalação.

### 2. Comando `esteira`

- Fonte: `infra/esteira` (bash, executável). O `install.sh` o baixa de `$ESTEIRA_SOURCE/infra/esteira`
  a cada execução e grava em `${ESTEIRA_BIN_DIR:-/usr/local/bin}/esteira` (modo 755). Se não puder
  escrever ali, grava em `$ESTEIRA_DIR/esteira` e diz isso na mensagem final.
- O comando acha a instalação no primeiro destes diretórios que tenha um `docker-compose.yml`:
  `$ESTEIRA_DIR`, `/opt/esteira`, `$HOME/esteira`. Sem nenhum: erro `O Esteira 3D não está instalado
  nesta máquina` com o comando de instalação, saída 1.
- Subcomandos (sem argumentos, `ajuda` ou desconhecido: imprime o uso; desconhecido sai com 2):
  - `status`: `docker compose ps -a`; depois a resposta de `/api/v1/health` consultada por dentro
    do container da API (ver "Consultas à API" abaixo); depois a porta 80 do Caddy, como o
    `check_site` do `install.sh` faz (`Caddy: respondendo na porta 80` ou `Caddy: não respondeu na
    porta 80`); por fim, se `/api/v1/setup` disser `needed`, a linha `Primeiro acesso pendente: abra
    <PUBLIC_URL>/app com o código XXXXX-XXXXX`.
  - `logs [serviço]`: `docker compose logs -f --tail=200 [serviço]`.
  - `backup`: `docker compose exec backup /backup.sh`, depois `ls -lh /data/backups`.
  - `restaurar [arquivo] [--sim]`: sem arquivo, lista os `db-*.dump` disponíveis e sai. Com arquivo
    (nome simples ou caminho `/data/backups/...`): pergunta `Isso substitui o banco atual pelo dump
    <nome> e repõe os uploads do mesmo backup por cima dos atuais. Continuar? [s/N]` (`--sim`
    responde sim; qualquer outra resposta cancela com saída 1); então `docker compose stop api`,
    `exec -T backup /restore.sh /data/backups/<nome>`, `docker compose up -d api` (recria a API, que
    aplica migrações pendentes) e, se existir `uploads-<mesmo carimbo>.tar.gz`, extrai-o por cima de
    `/data/uploads` **pelo container da API** (`exec -T api tar -xzf ... -C /data/uploads`): é ele
    que monta os uploads para escrita, com o usuário `node`, dono dos arquivos; o container de backup
    os monta só para leitura e assim continua. Repor por cima não apaga arquivos enviados depois do
    backup (ficam órfãos, sem dano). Em qualquer falha, a API volta a subir antes de sair com erro.
  - `atualizar`: `curl -fsSL $ESTEIRA_SOURCE/infra/install.sh | bash` (sem argumento: mantém o
    endereço).
  - `senha <e-mail> [nova-senha]`: sem a senha, lê duas vezes sem eco e exige que batam; roda
    `docker compose exec -T api node dist/cli/users.js users reset-password --email <e-mail>
    --password <senha>`.
  - `atualizar` exporta `ESTEIRA_DIR` (o diretório que achou) e repassa `ESTEIRA_SOURCE`, para a
    atualização cair na mesma instalação.
- **Consultas à API.** Com `PUBLIC_URL=https://...` o Caddy responde na porta 80 só com o
  redirecionamento para https, e a 443 depende de DNS e certificado. Por isso `install.sh` e
  `esteira` leem `/api/v1/setup` e `/api/v1/health` por dentro do container da API, que não tem
  curl: `docker compose exec -T api node -e "fetch('http://localhost:3000/api/v1/<rota>')..."`,
  imprimindo o corpo e saindo com 1 se a resposta não for 2xx. A porta 80 continua sendo conferida
  só como "o Caddy está de pé" (`check_site`), em que o redirecionamento conta como sucesso.
- Testes: `apps/api/test/esteira-cli.spec.ts`, com os mesmos dublês de `docker` e `curl` do
  `install-script.spec.ts`, extraídos para um helper comum (`apps/api/test/shell-stubs.ts`). O
  `install.sh` regrava o `esteira` por arquivo temporário e `mv`, para não quebrar um `esteira
  atualizar` em andamento.

### 3. Código de primeiro acesso

- Formato: 10 caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sem 0/O/1/I), mostrado
  como `XXXXX-XXXXX`. Entropia de 50 bits; junto com o limite de tentativas da rota, inviável de
  adivinhar.
- `ensureConfig` gera `SETUP_CODE` no `secrets.env` com os outros segredos e o arquivo derivado
  `setup_code` (modo 644, com quebra de linha final), pelo mesmo `random`. Um `secrets.env` que já
  exista sem `SETUP_CODE` recebe a chave acrescentada, sem tocar nos valores existentes: é o caso
  de quem instalou antes desta mudança. `setup_code` é refeito só quando falta, como os outros
  derivados.
- API: `SETUP_CODE` é opcional em `development` e `test` e obrigatório em `production` (mensagem:
  `obrigatório em produção; o serviço init o gera no volume esteira_config`). `GET /api/v1/setup`
  passa a devolver `{ needed, codeRequired }`, com `codeRequired = SETUP_CODE definido`.
  `POST /api/v1/setup` aceita `code` opcional no corpo; quando `SETUP_CODE` está definido, o código
  enviado é normalizado (maiúsculas, sem `-` e sem espaços) e comparado em tempo constante; ausente
  ou diferente → 401 `Código de primeiro acesso incorreto`, antes de qualquer tentativa de criar o
  usuário. 401 e não 403, porque 403 já é a resposta da guarda de origem, com outra mensagem no
  painel. O limite de tentativas da rota continua o mesmo do login. `ADMIN_*` e a CLI não envolvem o
  código.
- `.env.test` ganha `SETUP_CODE=ABCDE-FGHJK`; os testes e2e enviam `abcde fghjk` (prova a
  normalização), sem código (401) e com código errado (401). `.env.example` documenta `SETUP_CODE`
  como opcional em desenvolvimento.
- Painel: `SetupSchema` ganha `code: z.string().trim().optional()`. O formulário mostra o campo
  **Código de primeiro acesso** (descrição: `Aparece no final do comando de instalação e em
  esteira status`) quando `codeRequired` é verdadeiro. 401 vira a mensagem `Código de primeiro
  acesso incorreto. Ele aparece no final do comando de instalação e em esteira status.`
- `install.sh`: depois de confirmar o site, consulta `/api/v1/setup` por dentro do container (ver
  "Consultas à API"); se `needed`, lê o código com `docker compose exec -T api cat
  /run/esteira/setup_code` e imprime `Abra <PUBLIC_URL>/app e use o código de primeiro acesso:
  XXXXX-XXXXX` (na primeira instalação e em qualquer execução enquanto o primeiro acesso estiver
  pendente). Com o primeiro acesso feito, nada de código. Se a consulta falhar, imprime só
  `Para ver o código de primeiro acesso: esteira status`.
- CI: a fumaça lê o código do container, prova 401 sem código e 201 com ele.

### 4. Docker pelo script

- `check_docker`: se `docker compose version` responde, segue. Se não há `docker` no `PATH`: exige
  root (`id -u` = 0; senão `O Docker não está instalado e só o root pode instalá-lo. Entre como root
  ou use sudo e rode o comando de novo.`), imprime `Instalando o Docker pelo instalador oficial
  (get.docker.com)...`, roda `curl -fsSL https://get.docker.com | sh` e confere de novo; se ainda
  não responde, falha com `O Docker foi instalado, mas docker compose não respondeu. Veja a saída
  acima.` Se há `docker` mas não `docker compose` (Docker antigo do Ubuntu): falha com `Este Docker
  é antigo, sem docker compose. Instale o plugin (apt-get install docker-compose-plugin) ou o Docker
  oficial (curl -fsSL https://get.docker.com | sh) e rode o comando de novo.`
- Testes: dublê de `id` (devolve 1000 no caso sem root) e dublê de `curl` que, para
  `get.docker.com`, devolve um script que cria o dublê de `docker` no `PATH` do teste.

### Documentação

- `docs/instalacao-vps.md`: seção 2 vira opcional (o comando instala o Docker se faltar); seção 4
  lista o que mais o comando faz (instala o `esteira`, imprime o código, apaga imagens antigas);
  seção 5 explica o código; seções 7 e 8 citam `esteira atualizar` e `/usr/local/bin/esteira`.
- `docs/operacao.md`: reescrito em torno de `esteira ...`, com os equivalentes em `docker compose`
  numa nota curta para quem quiser ver por baixo.
- `README.md`: "Rodar com Docker" cita o `esteira` e o código.

## O que fica para o construtor

Textos exatos de uso e de erro que não estão citados acima, layout do campo de código no formulário
(segue os outros campos), nomes de funções nos scripts, ordem dos passos nos documentos.
