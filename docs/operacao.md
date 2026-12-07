# Operação em produção

Como acompanhar, atualizar e recuperar o Esteira 3D num servidor com Docker (por exemplo, uma VPS
da Hostinger). A instalação do zero está em [instalacao-vps.md](instalacao-vps.md).

O dia a dia é um comando, instalado junto com o sistema: `esteira`. Rode de qualquer pasta, como
`root` (ou com `sudo`):

```
esteira status                  serviços, saúde da API e primeiro acesso pendente
esteira logs [serviço]          acompanha os logs (api, web, caddy, postgres, redis, backup)
esteira backup                  faz um backup agora e lista os arquivos
esteira restaurar [arquivo]     restaura o banco e os uploads de um backup; sem arquivo, lista os dumps
esteira atualizar               atualiza o sistema para a última versão publicada
esteira senha <e-mail> [senha]  troca a senha de um usuário (sem a senha, pergunta sem mostrar)
esteira ajuda                   mostra esta lista
```

Ele acha a instalação sozinho (`/opt/esteira` ou `~/esteira`, onde estão o `docker-compose.yml` e o
`.env`) e, por baixo, roda `docker compose` lá dentro. Os poucos comandos que ele não cobre
(reiniciar um serviço, parar tudo, `rclone`) aparecem abaixo como `docker compose ...`: rodam em
`/opt/esteira`, e o compose lê o `.env` dali sozinho, sem `-f` nem `--env-file`. A tabela "Por
baixo", no fim, traz o equivalente de cada subcomando.

## Acompanhar

- **Estado:** `esteira status` lista os containers (o `init` aparece como `Exited (0)`: ele gera a
  configuração na primeira subida e sai), diz se a API está saudável, se o Caddy responde na porta
  80 e, enquanto ninguém criou o administrador, mostra o código de primeiro acesso.
- **Logs:** `esteira logs api` (ou `web`, `caddy`, `postgres`, `redis`, `backup`); sem o serviço,
  todos juntos. Mostra as últimas 200 linhas e segue; Ctrl-C sai.
- **Reiniciar um serviço:** `docker compose restart api`.
- **Parar tudo:** `docker compose down` (os dados ficam nos volumes; `down -v` apagaria tudo,
  inclusive o banco e os segredos: não use sem um backup restaurável em mãos).

## Atualizar

`esteira atualizar`. É o comando de instalação rodando de novo, sem o endereço: baixa o
`docker-compose.yml` e o `esteira` mais recentes, puxa as imagens novas, reinicia só o que mudou e
apaga as imagens antigas. A API aplica as migrações pendentes do banco sozinha ao subir. Nada é
apagado dos dados.

Para **mudar o endereço** (domínio novo), rode o comando de instalação com o endereço novo (seção 4
de [instalacao-vps.md](instalacao-vps.md)). O Caddy emite o certificado novo e o cookie de sessão
passa a valer para ele.

## Administrador inicial e senhas

Enquanto o sistema não tem nenhum usuário, abrir `https://SEU-DOMINIO/app` mostra a tela de
**Primeiro acesso**, que cria a conta de administrador e já entra. Ela pede o **código de primeiro
acesso**, gerado na primeira subida: aparece no final do comando de instalação e em `esteira status`
enquanto o primeiro acesso estiver pendente. Só quem está no servidor o vê; assim, quem descobrir o
endereço antes de você não cria o administrador. Depois do primeiro usuário essa tela deixa de
existir.

Alternativa por variáveis: `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `ADMIN_NAME` no `.env` e
`docker compose up -d`; a API cria esse usuário ao subir, só se ainda não existir nenhum, sem pedir
código. Depois, apague as três linhas do `.env`.

- **Trocar a senha de alguém** (por exemplo, a única pessoa administradora esqueceu a dela):
  `esteira senha ana@exemplo.com`. Pergunta a senha nova duas vezes, sem mostrar. Num script, passe a
  senha como segundo argumento.
- **Criar outro administrador pela linha de comando:**

```bash
docker compose exec api node dist/cli/users.js users create-admin --email ana@exemplo.com --name Ana --password 'senha-forte-1'
```

## Onde ficam os segredos

A chave da sessão, a chave de cifra, a senha do banco e o código de primeiro acesso são gerados na
primeira subida pelo serviço `init` e ficam no volume `esteira_config` (`/run/esteira` dentro dos
containers): `secrets.env` (só a API lê), `postgres_password` (o PostgreSQL lê ao criar o banco),
`database_url` (o backup lê) e `setup_code` (o código de primeiro acesso, que `esteira status`
mostra). Ninguém precisa conhecê-los. Se precisar da senha do banco para algum comando manual:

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

- **Rodar um backup agora e ver os arquivos:** `esteira backup`
- **Só ver os arquivos:** `esteira restaurar` (sem nome de arquivo, ele só lista)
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
   `docker compose up -d`. O próximo backup já envia a cópia (ou force um com `esteira backup`).

Outros destinos do rclone (S3, Backblaze, outro servidor por SFTP) seguem o mesmo caminho; só muda o
tipo escolhido no `rclone config`.

## Restaurar

`esteira restaurar`, sem arquivo, lista o que há no volume de backups. Com o nome de um dump:

```bash
esteira restaurar db-20261205-030000.dump
```

Ele pergunta antes de mexer e então: para a API (para ninguém gravar no meio), restaura o banco a
partir do dump, religa a API e, se existir o `uploads-20261205-030000.tar.gz` do mesmo backup, repõe
os uploads dele por cima dos atuais (arquivos enviados depois do backup continuam lá; os que já
existiam voltam à versão do backup). Se a restauração do banco falhar, a API é religada mesmo assim e
o comando diz o que aconteceu. Num script, acrescente `--sim` para pular a pergunta.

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

## Disco

Dois cuidados já vêm prontos, para o disco da VPS não encher sozinho:

- os logs de cada container são limitados pelo Docker a 3 arquivos de 10 MB por serviço (está no
  `docker-compose.yml`); `esteira logs` continua mostrando os mais recentes;
- a cada `esteira atualizar`, as imagens de versões anteriores deste projeto são apagadas
  (`docker image prune` com filtro; imagens de outros projetos na mesma máquina ficam).

Para ver o uso: `df -h /` e `docker system df`. Os backups locais seguem `BACKUP_RETENTION_DAYS`
(padrão 14 dias).

## Problemas comuns

- **O site não abre com HTTPS:** confira se o domínio aponta para o IP do servidor (`dig +short
SEU-DOMINIO`) e se as portas 80 e 443 estão liberadas no firewall; `esteira logs caddy` mostra a
  emissão do certificado.
- **Login dá "Origem não permitida":** o `PUBLIC_URL` do `.env` precisa ser exatamente o endereço
  que aparece no navegador. Rode o comando de instalação de novo com o endereço certo.
- **A tela de primeiro acesso diz "Código de primeiro acesso incorreto":** o código é o que apareceu
  no final da instalação; `esteira status` o mostra de novo enquanto o primeiro acesso estiver
  pendente. Maiúsculas, minúsculas e o traço não importam.
- **`esteira` diz que o Esteira 3D não está instalado:** ele procura o `docker-compose.yml` em
  `/opt/esteira` e em `~/esteira`. Se a instalação está em outro lugar, aponte:
  `ESTEIRA_DIR=/caminho esteira status`.
- **A API não sobe e os logs falam em "Configuração inválida":** a mensagem diz qual variável está
  errada. Se for `DATABASE_URL`, `SESSION_SECRET`, `APP_ENCRYPTION_KEY` ou `SETUP_CODE`, o volume
  `esteira_config` foi mexido; veja "Onde ficam os segredos".
- **A API não sobe e os logs falam em senha do banco:** o volume `esteira_config` foi apagado e
  recriado com uma senha nova, mas o banco (`esteira_pgdata`) ainda tem a antiga. Restaure o
  `secrets.env` de um backup do volume ou, com um dump do banco em mãos, recrie `esteira_pgdata`.
- **O cartão Backup fica em "atenção" ou "fora do ar":** `esteira logs backup` mostra a saída do
  último `backup.sh`; o erro mais comum é `RCLONE_REMOTE` errado ou o acesso ao Google Drive
  expirado.

## Por baixo

Tudo que o `esteira` faz é `docker compose` dentro de `/opt/esteira` (ou `~/esteira`):

| Comando                    | Equivalente                                                                                                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `esteira status`           | `docker compose ps -a`; `GET /api/v1/health` e `GET /api/v1/setup` por dentro do container da API; `curl` na porta 80 com o `Host` do `PUBLIC_URL`                                                               |
| `esteira logs api`         | `docker compose logs -f --tail=200 api`                                                                                                                                                                          |
| `esteira backup`           | `docker compose exec backup /backup.sh` e `docker compose exec backup ls -lh /data/backups`                                                                                                                      |
| `esteira restaurar <dump>` | `docker compose stop api`; `docker compose exec backup /restore.sh /data/backups/<dump>`; `docker compose up -d api`; `docker compose exec api tar -xzf /data/backups/uploads-<carimbo>.tar.gz -C /data/uploads` |
| `esteira atualizar`        | `curl -fsSL .../infra/install.sh \| bash`, que faz `docker compose pull`, `docker compose up -d --remove-orphans` e `docker image prune` com filtro                                                              |
| `esteira senha <e-mail>`   | `docker compose exec api node dist/cli/users.js users reset-password --email <e-mail> --password <senha>`                                                                                                        |
