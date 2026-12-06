# Operação em produção

Como subir, atualizar, acompanhar e recuperar o Esteira 3D num servidor com Docker (por exemplo,
uma VPS da Hostinger). A instalação do zero está em [instalacao-vps.md](instalacao-vps.md).

Todos os comandos abaixo rodam em `/opt/esteira` (ou `~/esteira`), onde o instalador deixou o
`docker-compose.yml` e o `.env`. O `docker compose` lê os dois sozinho, sem `-f` nem `--env-file`.

## Subir e atualizar

- **Atualizar:** rode o comando de instalação de novo, sem o endereço
  (`curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash`),
  ou, em `/opt/esteira`, `docker compose pull && docker compose up -d`. A API aplica as migrações
  pendentes do banco sozinha ao subir. Nada é apagado.
- **Estado dos serviços:** `docker compose ps`. A coluna de saúde da API vem de `GET /api/v1/health`.
  O serviço `init` só aparece em `docker compose ps -a`, como `Exited (0)`: ele gera a configuração
  na primeira subida e sai.
- **Logs:** `docker compose logs -f api` (ou `web`, `caddy`, `postgres`, `redis`, `backup`).
- **Reiniciar um serviço:** `docker compose restart api`.
- **Parar tudo:** `docker compose down` (os dados ficam nos volumes; `down -v` apagaria tudo,
  inclusive o banco e os segredos: não use sem um backup restaurável em mãos).
- **Mudar o endereço (domínio novo):** rode o comando de instalação com o endereço novo. O Caddy
  emite o certificado novo e o cookie de sessão passa a valer para ele.

## Administrador inicial

Enquanto o sistema não tem nenhum usuário, abrir `https://SEU-DOMINIO/app` mostra a tela de
**Primeiro acesso**, que cria a conta de administrador e já entra. Depois do primeiro usuário essa
tela deixa de existir.

Alternativa por variáveis: `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `ADMIN_NAME` no `.env` e
`docker compose up -d`; a API cria esse usuário ao subir, só se ainda não existir nenhum. Depois,
apague as três linhas do `.env`.

Para criar outro administrador ou trocar uma senha pela linha de comando (por exemplo, se a única
pessoa administradora esqueceu a senha), dentro do container da API:

```bash
docker compose exec api node dist/cli/users.js users create-admin --email ana@exemplo.com --name Ana --password 'senha-forte-1'
docker compose exec api node dist/cli/users.js users reset-password --email ana@exemplo.com --password 'outra-senha-1'
```

## Onde ficam os segredos

A chave da sessão, a chave de cifra e a senha do banco são geradas na primeira subida pelo serviço
`init` e ficam no volume `esteira_config` (`/run/esteira` dentro dos containers): `secrets.env` (só a
API lê), `postgres_password` (o PostgreSQL lê ao criar o banco) e `database_url` (o backup lê).
Ninguém precisa conhecê-los. Se precisar da senha do banco para algum comando manual:

```bash
docker compose exec backup cat /run/esteira/postgres_password
```

Esse volume faz parte dos dados: sem ele a API não acessa o banco. Entra no mesmo cuidado que
`esteira_pgdata`.

## Backup

O container `backup` roda todo dia às 3h (fuso `TZ` do `.env`; padrão `America/Sao_Paulo`) o script
`/backup.sh`:

1. `pg_dump` do banco em `db-<data>-<hora>.dump` (formato custom, compactado);
2. `uploads-<data>-<hora>.tar.gz` com as fotos e arquivos enviados;
3. apaga cópias locais mais velhas que `BACKUP_RETENTION_DAYS` dias (padrão 14);
4. se `RCLONE_REMOTE` estiver definido, envia os dois arquivos novos para lá;
5. grava `status.json` com a data do último sucesso, se há cópia externa e o último erro.

Os arquivos ficam no volume `esteira_backups` (`/data/backups` dentro dos containers `api` e
`backup`). A API lê o `status.json` e o painel mostra, na página Início, o cartão **Backup**: `ok`,
`atenção` (mais de 36 h sem sucesso) ou `fora do ar` (o último backup falhou, com a mensagem). O
`health` da API não fica 503 por causa do backup; o aviso é visual.

- **Rodar um backup agora:** `docker compose exec backup /backup.sh`
- **Ver os arquivos:** `docker compose exec backup ls -lh /data/backups`
- **Ver o status:** `docker compose exec backup cat /data/backups/status.json`

### Cópia externa no Google Drive (rclone)

A configuração do rclone fica no volume `esteira_rclone_config`, então sobrevive a atualizações.

1. No computador (não no servidor), instale o rclone e rode `rclone authorize "drive"`. Vai abrir o
   navegador para autorizar a conta do Google; ao final ele imprime um token JSON.
2. No servidor: `docker compose exec backup rclone config`. Escolha `n` (novo remoto), nome `gdrive`,
   tipo `drive`, deixe `client_id` e `client_secret` em branco, escopo `drive.file` (acesso só ao que
   o rclone criar), e quando perguntar se é uma máquina sem navegador (`auto config`), responda `n` e
   cole o token do passo 1.
3. Teste: `docker compose exec backup rclone lsd gdrive:`
4. No `.env`, acrescente `RCLONE_REMOTE=gdrive:esteira-backups` e aplique:
   `docker compose up -d`. O próximo backup já envia a cópia (ou force um com `/backup.sh`).

Outros destinos do rclone (S3, Backblaze, outro servidor por SFTP) seguem o mesmo caminho; só muda o
tipo escolhido no `rclone config`.

## Restaurar

Restaurar substitui o conteúdo do banco pelo do dump. Pare a API antes, para ninguém gravar no
meio da restauração:

```bash
docker compose stop api
docker compose exec backup /restore.sh /data/backups/db-20261205-030000.dump
docker compose start api
```

Para os uploads, extraia o tar no volume:

```bash
docker compose exec backup sh -c 'tar -xzf /data/backups/uploads-20261205-030000.tar.gz -C /data/uploads'
```

Se o arquivo só existe na cópia externa, traga-o antes:
`docker compose exec backup rclone copy gdrive:esteira-backups/db-20261205-030000.dump /data/backups/`.

### Testar a restauração sem mexer no banco de verdade

Um backup só vale se restaura. Faça este teste de vez em quando (e logo depois de configurar):

```bash
docker compose exec postgres createdb -U esteira esteira_teste_restauracao
SENHA=$(docker compose exec backup cat /run/esteira/postgres_password)
docker compose exec -e DATABASE_URL="postgresql://esteira:$SENHA@postgres:5432/esteira_teste_restauracao" backup /restore.sh /data/backups/db-20261205-030000.dump
docker compose exec postgres psql -U esteira -d esteira_teste_restauracao -c '\dt'
docker compose exec postgres dropdb -U esteira esteira_teste_restauracao
```

Troque o nome do arquivo por um dump real. O `\dt` deve listar as tabelas (`users`,
`_prisma_migrations`...).

## Problemas comuns

- **O site não abre com HTTPS:** confira se o domínio aponta para o IP do servidor (`dig +short
SEU-DOMINIO`) e se as portas 80 e 443 estão liberadas no firewall; `docker compose logs caddy`
  mostra a emissão do certificado.
- **Login dá "Origem não permitida":** o `PUBLIC_URL` do `.env` precisa ser exatamente o endereço
  que aparece no navegador. Rode o comando de instalação de novo com o endereço certo.
- **A API não sobe e os logs falam em "Configuração inválida":** a mensagem diz qual variável está
  errada. Se for `DATABASE_URL`, `SESSION_SECRET` ou `APP_ENCRYPTION_KEY`, o volume `esteira_config`
  foi mexido; veja "Onde ficam os segredos".
- **A API não sobe e os logs falam em senha do banco:** o volume `esteira_config` foi apagado e
  recriado com uma senha nova, mas o banco (`esteira_pgdata`) ainda tem a antiga. Restaure o
  `secrets.env` de um backup do volume ou, com um dump do banco em mãos, recrie `esteira_pgdata`.
- **O cartão Backup fica em "atenção" ou "fora do ar":** `docker compose logs backup` mostra a saída
  do último `backup.sh`; o erro mais comum é `RCLONE_REMOTE` errado ou o acesso ao Google Drive
  expirado.
