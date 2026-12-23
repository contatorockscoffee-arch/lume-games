# Lume Games API

Serviço no Railway (projeto **Lume Games**, serviço `lume-api`). Ele é publicado a partir deste repositório, branch `main`, usando o `cloud/Dockerfile`.

Endereço: `https://lume-api-production-1838468f.up.railway.app`

Dados guardados no volume (`/data`):
- `LUME_DB`: contas e aparelhos, em JSON.
- `saves/<usuário>/`: os saves.
- `archive/<usuário>.bin`: sessão do Internet Archive criptografada, quando configurada.

Não armazena senhas do Archive. A sessão é opcional e guarda somente os cookies criptografados com `LUME_ARCHIVE_SESSION_KEY`.

Variáveis de ambiente:

| Variável | Para que serve |
|---|---|
| `LUME_SESSION_SECRET` | Obrigatória: longa e aleatória. Sem ela, ou com a do exemplo, o servidor não liga. Trocar desconecta todo mundo. |
| `LUME_PROXY` | Quem está na frente do servidor e informa o IP do visitante: `railway` (X-Real-IP), `cloudflare` (túnel, CF-Connecting-IP), `caddy` (último X-Forwarded-For) ou `nenhum`. Padrão: `railway` no Railway, `nenhum` fora dele (aí, atrás de um proxy, os limites por IP são divididos por todo mundo). |
| `LUME_DB` | Caminho do JSON de contas. |
| `LUME_SAVE_QUOTA_MB` | Cota por conta. Padrão: 256. Versões anteriores e apagadas ocupam o que sobra dela (no mínimo 1/4); passou, saem as mais velhas. |
| `LUME_SAVE_MAX_FILE_MB` | Tamanho máximo de um arquivo. Padrão: 48. |
| `LUME_PUBLIC_URL` | Opcional. Padrão: `https://$RAILWAY_PUBLIC_DOMAIN`. |
| `LUME_DONATION_URL` | Link de doação. |
| `LUME_ARCHIVE_SESSION_KEY` | Chave secreta obrigatória para habilitar o relay autenticado do Archive. Gere uma chave aleatória forte e configure-a como segredo no Railway. |
| `LUME_ARCHIVE_DIR` | Pasta do volume para as sessões criptografadas. Padrão: ao lado do `LUME_DB`. |

Cópias de segurança: ao lado do banco ficam `<banco>.copia-<ms>` (no máximo uma por hora; as 5 últimas e a última de cada um de 7 dias). Se o banco
ficar ilegível, ou sumir havendo cópias, o servidor responde 503 e não grava nada. Para voltar: pare o servidor e copie uma delas por cima do banco.

Limites de login: 30 pedidos em 10 minutos por IP; por e-mail, 10 erros por IP, ou 3 quando a conta já levou 30 erros somando todos os IPs. A conta
nunca é trancada: quem erra a senha dos outros só gasta as tentativas do próprio IP.

O armazenamento em JSON serve para poucos usuários. Para crescer, troque por PostgreSQL ou outro banco gerenciado.

## Contas

| Rota | O que faz |
|---|---|
| `POST /auth/register` `{email, password}` | Cria a conta. Devolve `201 {token, user}`. O token de sessão vale 30 dias. |
| `POST /auth/login` `{email, password}` | Devolve `200 {token, user}`. |
| `GET /me` | Devolve `{user, device}`. |
| `POST /auth/sair-de-todos` | Derruba todas as sessões e desconecta todos os aparelhos da conta. Devolve `{token}` novo para quem pediu. Sessão de aparelho não pode (403). |

Todas as rotas protegidas usam `Authorization: Bearer <token>`.

## Sessão do Internet Archive

O Desktop abre o login oficial do Archive em uma sessão persistente do Electron. Depois que o usuário entra, ele pode sincronizar a sessão com a conta Lume. O servidor recebe somente os cookies do domínio `archive.org`, cifra-os em repouso e nunca recebe a senha.

| Rota | O que faz |
|---|---|
| `GET /archive/session` | Informa se o relay está habilitado e se há uma sessão salva; não devolve cookies. |
| `PUT /archive/session` | Recebe os cookies exportados pelo Desktop e os cifra para a conta autenticada. |
| `DELETE /archive/session` | Apaga a sessão salva. |
| `GET /archive/proxy?u=<URL Archive>` | Faz o download autenticado para o PS4/cliente vinculado, seguindo até 6 redirecionamentos somente dentro de `archive.org`. Mantém `Range` para retomada. |

Sem `LUME_ARCHIVE_SESSION_KEY`, as rotas retornam que o recurso está desabilitado e nenhum cookie é persistido.

## Conectar um aparelho por código (PS4)

1. O aparelho chama `POST /device/start {name}` e recebe `{code, pollId, url, link, expiresIn: 600}`.
   - `code` tem 6 caracteres (sem 0/O/1/I).
   - `link` já leva o código; o PS4 mostra esse link como QR code.
2. A pessoa confirma o código de duas formas:
   - na página `GET /vincular?c=CODE` (celular ou PC: entra ou cria conta, vê o nome do aparelho por `POST /device/info {code}` e confirma);
   - ou em qualquer app já logado, com `POST /device/approve {code}` (Bearer da conta). O código pode vir com hífen ou espaço.
3. O aparelho consulta `GET /device/poll?id=<pollId>` a cada 3 s. As respostas são:
   - `202`: ainda pendente;
   - `200 {token, email}`: conectado (o token é entregue uma vez só);
   - `410`: o código expirou.

Detalhes do token do aparelho:
- Vale 1 ano e leva o id do aparelho.
- `GET /devices` lista os aparelhos.
- `POST /devices/revoke {id}` desconecta um aparelho. Sem `id`, desconecta o próprio aparelho que fez o pedido.

## Perfil, Comunidade e salas de bate-papo (Lume Homebrew desktop 2.5.0)

O perfil fica na conta (`db.users[].profile`). Para os outros só aparecem apelido, avatar, bio, console favorito, cidade, cor e se está online. **E-mail e idade nunca saem para outras pessoas.** Quem desliga "aparecer na lista" (`listed:false`) some da lista de usuários.

| Rota | O que faz |
|---|---|
| `GET /profile` | O próprio perfil (com idade e `listed`). |
| `PUT /profile` `{nickname, avatar, age, bio, favorite, city, color, listed}` | Grava. Apelido de 2 a 24 letras; avatar = id da galeria (`lume-...`); idade 5–120 ou vazia; bio até 160. |
| `GET /users` | Pessoas da Comunidade (só campos públicos), sem quem saiu da lista e sem bloqueios. |
| `GET /rooms` | Salas: 6 oficiais (Geral, Ajuda, Jogos antigos, PS4, Emuladores, Homebrew) + as criadas pelas pessoas, com quantos estão nela agora. |
| `POST /rooms` `{name, topic}` | Cria sala (nome de 3 a 32 letras, único; até 3 por pessoa; até 200 no total). |
| `GET /rooms/messages?r=<sala>&after=<iso>` | As 150 últimas mensagens (ou as novas/alteradas depois de `after`) + quem está na sala (últimos 90 s). |
| `POST /rooms/send` `{room, text}` | Só texto e emoji, até 500 caracteres, 20 por minuto. |
| `POST /rooms/react` `{room, id, emoji}` | Liga/desliga uma reação (👍 ❤️ 😂 😮 😢 🔥 🎮 👏). |
| `POST /rooms/delete-message` `{room, id}` | Quem escreveu (ou quem criou a sala) apaga. |
| `POST /rooms/delete` `{room}` | Quem criou apaga a sala. As oficiais não podem ser apagadas. |
| `GET /messages` | Conversas privadas, com não lidas. |
| `GET /messages/with?u=<id>&after=<iso>` | Uma conversa privada (marca como lida). |
| `POST /messages/send` `{to, text}` | Mensagem privada (até 1000 caracteres). |
| `POST /block` `{id, blocked}` | Bloqueia/desbloqueia: sem mensagens privadas, um some da lista do outro e as mensagens de quem você bloqueou somem das salas. |

Arquivos no volume: `mensagens/sala-<id>.json` (500 últimas por sala) e `mensagens/<par>.json` (300 últimas por conversa privada), em `LUME_MESSAGES_DIR` (padrão: ao lado do `LUME_DB`). Quem está na sala fica só na memória.
Teste: `node cloud/test-comunidade.mjs` (servidor local em porta aleatória, 74 verificações).

## Moderação da Comunidade (desktop 2.6.0)

- **Quem modera:** variável `LUME_ADMIN_IDS` no Railway = ids de conta separados por vírgula (o app mostra o "ID da conta" no perfil). Nunca pelo e-mail.
- **Regras:** `GET /community/rules` (texto e versão) e `POST /community/rules` (aceitar). Sem aceitar, não manda mensagem, não reage e não cria sala (HTTP 428, `needRules`).
- **Denunciar:** `POST /reports {kind:'sala'|'privado'|'perfil', room, id, user, reason, note}`. Motivos: ofensa, spam, improprio, golpe, dados, outro. O servidor guarda uma cópia do texto denunciado. Limite: 15 por hora.
- **Painel (só moderação):** `GET /mod/reports[?status=todas]`, `GET /mod/users?q=`, `POST /mod/report {id,status}`, `POST /mod/delete-message {report}`, `POST /mod/mute {user,minutes,reason}` (0 = tirar), `POST /mod/ban {user,banned,reason}`, `POST /mod/unlist {user,hidden}`. A moderação também apaga qualquer mensagem ou sala nas rotas das salas. Tudo fica registrado em `db.modLog`.
- **Banida:** não usa a Comunidade (403 `banned`), some das listas e as mensagens dela somem das salas. **Silenciada:** não manda nada até `mutedUntil`.
- **Automático:** palavrões e ofensas viram asteriscos (lista `BAD_WORDS` no `server.js` + `LUME_BAD_WORDS`; pega 0/1/3/4/5/7/@/$ no lugar de letras e letras repetidas); apelido, cidade e nome de sala ofensivos são recusados; anti-flood (`LUME_FLOOD_PER_10S`, padrão 5 mensagens em 10 s, e nada de repetir a mesma mensagem seguida); links bloqueados para contas com menos de `LUME_LINK_MIN_DAYS` dias (padrão 7). A moderação não passa pelo anti-flood nem pelo bloqueio de links.

## Saves

### Formato dos caminhos

| Caminho | O que é |
|---|---|
| `saves/<console>/<arquivo>` | Save normal (bateria/SRAM, `.srm`). É igual entre o PS4 e o desktop, porque os cores são os mesmos. |
| `states/<aparelho>/<console>/<arquivo>` | Estado (save state). Cada aparelho tem o seu (`ps4`, `desktop`), porque o formato depende da versão do core. |

Regras dos nomes:
- `<console>` é o nome da pasta principal do Lume: `nes`, `snes`, `gb`, `gbc`, `gba`, `megadrive`, `mastersystem`, `gamegear`, `ps1`, `atari2600`, `arcade`, `pcengine`, etc. A lista completa está em `SYSTEMS` de `ps4-sdl-retro/SDL2/lume_retro.cpp`.
- `<arquivo>` é o nome do arquivo do jogo, sem extensão, mais `.srm` ou `.state`. Exemplo: `Super Mario World (USA).srm` para `Super Mario World (USA).sfc` ou `.zip`.
- Não podem aparecer `/ \ : * ? " < > |`, caracteres de controle, `.` nem `..`.

### Rotas

| Rota | O que faz |
|---|---|
| `GET /saves` | Devolve `{files:[{path,size,mtime,sha256,updatedAt,device}], usedBytes, quotaBytes}`. |
| `GET /saves?format=tsv` | Uma linha por arquivo: `path\tsize\tmtime\tsha256`. É o formato usado pelo PS4. |
| `GET /saves/file?p=<caminho>` | Devolve os bytes, com os cabeçalhos `x-lume-mtime` e `x-lume-sha256`. |
| `PUT /saves/file?p=<caminho>&mtime=<segundos>` | O corpo são os bytes do arquivo. |
| `DELETE /saves/file?p=<caminho>` | Apaga o arquivo. A última versão fica guardada no histórico. |

Detalhes do `PUT`:
- O cabeçalho opcional `X-Lume-Base: <sha256 da versão que o cliente conhecia>` (ou `none`, se o cliente achava que não existia nada) evita sobrescrever o que outro aparelho enviou. Se a nuvem tiver outra versão, a resposta é `409 {current}`.
- `&force=1` sobrescreve mesmo assim. A nuvem guarda as 3 versões anteriores de cada arquivo.
- A resposta normal é `200 {sha256}`.
- Os limites dão `413`: o arquivo passou do máximo ou a conta passou da cota.

### Regra de sincronização usada pelo PS4 (`ps4-sdl-retro/SDL2/lume_cloud.cpp`)

Por arquivo, compare três versões: a local, a da nuvem e a da última sincronização.

| Situação | O que fazer |
|---|---|
| Só a local mudou | Envia. |
| Só a nuvem mudou | Baixa. |
| As duas mudaram | Vence a de `mtime` mais novo. |

Quando as duas mudaram, nada se perde:
- se a nuvem vence, a cópia local fica ao lado como `<arquivo>.ps4-<data>.bak`;
- se a local vence, ela vai com `force=1` e a nuvem guarda a anterior.

Arquivos `.bak` e `.tmp` não sobem.

## Teste local

```
LUME_SESSION_SECRET=um-segredo-so-para-teste-local node cloud/server.js
```

Os dados ficam em `cloud/data.json` e `cloud/saves`. O teste ponta a ponta usado no desenvolvimento cobre:
- cadastro;
- pareamento;
- conflito;
- cota;
- caminhos inválidos;
- revogação.


## Catálogo da conta (`conta-catalogo.js`)

Lista particular de cada pessoa. Todas as rotas exigem a sessão da conta. Regras e formato dos registros: `docs/catalogo.md`.

| Rota | O que faz |
|---|---|
| `GET /conta/catalogo[?desde=N]` | Registros da conta (todos, ou só os que mudaram depois da versão N). ETag/304 e gzip. |
| `POST /conta/catalogo {base, mudancas, substituidas}` | Grava mudanças como versão nova. `base` diferente da atual: `409 {versao}`. Aceita gzip. |
| `GET /conta/catalogo/copias`, `POST /conta/catalogo/voltar {versao}` | Cópias anteriores (5 últimas e 1 por dia, 7 dias) e volta a uma delas. |
| `GET /conta/catalogo/substituidas` | Edições que perderam um choque entre dois PCs (as 500 últimas). |
| `POST /conta/catalogo/recebido`, `GET /conta/catalogo/aparelhos` | O aparelho avisa a versão que recebeu; a lista mostra quem está em dia. |
| `GET /conta/catalogo/resumo` | O que não vai para o PS4 e para o Bartop, com o motivo. |
| `PUT /conta/capa`, `GET /conta/capa/<sha256>.(jpg\|png)` | Capas escolhidas pela pessoa. |
| `GET /conta/ps4/estado.json`, `GET /conta/ps4/<lista>.json` | A lista da conta no formato do PS4/Bartop. Sem lista própria, devolve o catálogo geral. |

### Minhas contas (`ligacoes.js`)

Contas da mesma pessoa podem receber a lista da principal. Depois de ligada, `GET /conta/catalogo`, `/conta/ps4/*` e `/conta/capa/*` da outra
conta respondem com a lista da principal (sem fontes e sem favoritos), e mudar a lista responde 403. A lista própria fica guardada e volta ao desligar.

| Rota (só com a sessão do computador, não a do aparelho) | O que faz |
|---|---|
| `GET /conta/contas` | Qual conta é a principal desta, ou quais contas recebem a lista desta. |
| `POST /conta/contas/codigo` | A principal cria um código: 10 minutos, um uso, só o último vale. No disco fica só o resumo (HMAC). |
| `POST /conta/contas/ligar {codigo}` | A outra conta usa o código. 6 tentativas em 15 minutos. Sem corrente: ninguém recebe e repassa. |
| `POST /conta/contas/desligar {id?}` | Sem `id`, a conta que recebe se desliga; com `id`, a principal desliga uma das dela. |
