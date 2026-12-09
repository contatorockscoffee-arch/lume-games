# Inventário funcional da interface do Lume Desktop (branch `reforma`, versão 2.9.12)

Base: leitura do código. **O app não foi aberto**; o que é dedução está marcado "(deduzido)". Caminhos sem pasta são de `desktop/app/`.
Não foram abertos: `catalogs/`, `archive-roms.json`, `retro/db`, `lume-catalogs/`, `default-sources.js` nem dados do usuário.
Os anexos A a E (ids, ids criados por JS, data-*, CSS repetido, IPC) foram gerados por script e dão arquivo:linha de cada controle.

## Como ler as marcas

`[x]` quer dizer que a função existe no visual novo, no lugar dito em "Agora". Se ela foi experimentada, e com que resultado, está em [teste-desktop.md](teste-desktop.md).
Os endereços de arquivo e linha são do código antigo.

## 0. Defeitos que já existem (não atribuir à reforma)

1. **Baixar no PC pelo painel do jogo parece quebrado na 2.9.12 publicada.** `catalog-tools.js:134` chama `refreshDownloadOption`, que não é definida em nenhum .js de `desktop/` (conferido também na tag `desktop-v2.9.12` e em `origin/main`). Entrou no commit 2c4b71b. Todo caminho por `downloadDesktop` lança ReferenceError depois que o painel fecha: "Baixar no PC", linhas de arquivo, opções do grupo, "Baixar novamente", retomada. A fila por seleção (quadradinho + "Baixar selecionados") não passa por ali. Os testes do CI só leem esse trecho como texto, por isso não pegam.
2. **Administração › Juntar com link de foto colado falha.** `admin-ui.js:474` tem `/^https://S+$/i` (faltam as barras invertidas). O JavaScript aceita como divisão e, ao rodar, dá `ReferenceError: S is not defined` (reproduzido isolado em Node). Sem link colado, funciona.
3. **"Extrair automaticamente" (`#autoExtract`) e `#gamesKey` não são salvos.** Só são gravados no evento `close` de `#settingsDialog` (catalog-tools.js:119-125), mas a janela nunca abre e `close` virou função vazia (nav.js:98).
4. Os `focusin` de `#settingsDialog` (catalog-tools.js:117, loja-extra.js:306) não disparam: o conteúdo foi movido para a página. O estado do Internet Archive e das capas pode ficar velho (deduzido).

## 1. Ordem de carga e sobrescritas

**CSS** (index.html:10-12): `styles.css` → `density.css` → `shell.css`. Nenhum script injeta `<style>`.

**JS** (index.html:758-791, scripts clássicos, escopo global único): archive-volumes, compactados, agrupamento-codigo, app, downloads, queue-selection, catalog-tools, catalog-json, catalog-platforms, default-sources, consoles-loja, catalog-sources, admin-catalogo, catalogo-oficial, ftp-ui, retro-ui, favorites, cloud-ui, ftp-page, rp-page, bartop-page, nav, retro/botoes, settings-extra, avatars, profile-ui, moderation-ui, gamepad, shell, capas-chave, loja-extra, owner-capas, admin-ui, compactados-ui.

| Função | Cadeia (a última vence e chama a anterior) |
|---|---|
| `render` | app.js:68 → catalog-tools.js:47 → catalog-sources.js:364 → favorites.js:98 → shell.js:157 |
| `filteredItems` | app.js:65 → catalog-tools.js:31 → catalog-sources.js:358 → shell.js:56 |
| `openDetails` | app.js:124 (morta) → app.js:175 → catalog-tools.js:222 → catalog-sources.js:430 → loja-extra.js:209 → compactados-ui.js:16 |
| `downloadDesktop` | app.js:141 → catalog-tools.js:129 |
| `ensureCover` | catalog-tools.js:57 → loja-extra.js:121 |
| `showDownloads` | downloads.js:252 → nav.js:89 |
| `recordLocalCopy` | downloads.js:191 → nav.js:102 |
| `settingsDialog.showModal/close` | nav.js:98 (abre a aba; `close` não faz nada) |
| `lumeRetroUi.openConsole/backToConsoles` | shell.js:283 |

**Cliques interceptados na captura:** `#openFtp` e `#openChiaki` (nav.js:81-83, `stopImmediatePropagation`); `#searchToggle` tem 3 donos (app.js:126, catalog-tools.js:70, shell.js:262, vence o último); `#accountChip` profile-ui.js:277 vence shell.js:375; downloads.js:438 escuta `.nav-link,.brand,#searchToggle`.

**DOM criado ou movido em execução**

| Quem | O quê |
|---|---|
| shell.js:68-80 | cria `#lojaConsoles`, `#lojaCategorias`; move `.bulk-download-tools` para `#lojaToolbar`; esconde `#toggleFilters`, `#catalogOptions` e rótulo de `#catalogOrder` |
| shell.js:169-173 | `#letterRail` (A–Z) e `#letterFlash` |
| shell.js:302-318 | move o conteúdo de `#settingsDialog` para `#settingsColLeft/#settingsColRight` e esconde Fontes |
| gamepad.js:71-77 | `#osk` (teclado na tela) no `body` |
| queue-selection.js:14, favorites.js:47, downloads.js:328 | `.queue-select`, `.favorite-toggle`, `.card-transfer` dentro dos cards (há MutationObservers em `#grid`, `#retroGrid`, `#contentGrid`) |
| loja-extra.js:274 | `#lojaCoverBox` em Configurações |
| owner-capas.js:124, 163 | `#ownerPickDialog`, `#ownerCapasDialog` |
| admin-ui.js:322, 373, 450, 487, 593 | diálogos Editar, Capa, Juntar; conteúdo de `#adminPage`; `#adminCatalogoAbrir` |
| moderation-ui.js:49 | refaz `#communityRules` |

**Globais usadas entre arquivos (manter):** lumeNav, lumeShell, lumePad, lumeRetroUi, lumeFavorites, lumeCloudUi, lumeFtpPage, lumeRemotePlay, lumeBartop, lumeProfile, lumeCommunity, lumeModeration, lumeLoja, lumeOwner, lumeAdminUi, lumeCatalogoOficial, lumeQueueSelection, lumeSettingsExtra, lumeCovers, lumeCompactados, lumeConsolesLoja, lumeAgrupamento, lumeBotoes, lumeEstados (player), lumeAvatars, capasChave, lumeFiltroSecao, lumeDeveExtrair, **lumeCapasCi (o workflow capas.yml abre o app escondido e chama essa função)**.

**localStorage (não renomear):** meu-acervo-items-v1, meu-acervo-ftp-v1, meu-acervo-settings, meu-acervo-sources-v1, meu-acervo-catalog-sync-version, meu-acervo-download-history-v1, meu-acervo-local-library-v1, lume-desktop-download-queue-v1, lume-card-size-v1, lume-favorites-v1, lume-loja-console-v2, lume-loja-ordem-v1, lume-loja-secao-v1, lume-convite-conta-v1, lume-ftp-ordem-v1, lume-rp-v1, lume-perfil-v1, lume-sala-v1, lume-big-picture-sempre-v1, lume-big-picture-controle-v1, lume-catalogo-oficial-versao, lume-catalogo-oficial-formato, lume-admin-fontes-capa; no player, lume-video-CONSOLE e lume-controles-CONSOLE. IndexedDB: `lume-admin`.

## 2. Telas, diálogos e sobreposições

A troca de tela é por `hidden` + `body[data-view]` (nav.js:9-22). Marcar cada caixa ao conferir a reforma.

### 2.1 Login obrigatório `#loginGate` (index.html:15-37; shell.js:320-375)
- [x] Abre sozinho sem conta: `body.gate-on`, todo o resto fica `inert` (menos `#osk`, `#toast`). **Agora:** Tela de entrada, sozinha sem conta.
- [x] `#gateLoading`; abas `[data-gate-tab=login|register]`; `#gateEmail`, `#gatePassword`, `#gatePassword2` (só em criar conta); `#gateSubmit` "Entrar"/"Criar conta"; `#gateMessage` (validação, sem conexão). **Agora:** Tela de entrada.
- [x] Sucesso: aviso e Loja. **Agora:** Abre em Jogos (antes, Loja).

### 2.2 Cabeçalho `.topbar` (41-70; nav.js:78-84)
- [x] `.brand` → Loja; dicas `.shoulder` L1/R1. **Agora:** Alto da tela; a marca leva a Jogos (antes, Loja); L1/R1 aparecem no Big Picture.
- [x] Abas `.nav-link[data-view]`: Loja, Games, ROMs, Downloads (ponto `#downloadIndicator`), Emuladores, Comunidade (`#communityBadge`), Configurações, Administração (dono). **Agora:** Jogos, Loja, Emuladores, Downloads, Comunidade, Ajustes, Administração. Games, ROMs e Favoritos ficam dentro de Jogos.
- [x] `#bigPictureBtn` (shell.js:426); `#updatePill` (só baixando/pronta; clique instala, shell.js:402); `#openFtp`, `#openChiaki` "Conectar PS4", `#openBartop` (estados `active`, `configured`; `.label-long/.label-short`); `#searchToggle`; `#accountChip` (avatar, ponto, `--ring`) → perfil. **Agora:** Alto à direita; FTP, PS4 e Bartop dentro de Aparelhos.

### 2.3 Loja `#inicio` / `#library` (72-138)
- [x] `#searchInput` (90 ms, app.js:126), `#itemCount`, `#cardSize` 160-300 (app.js:7), `#catalogKicker`, `#catalogHeading`, `#catalogSummary`. **Agora:** Loja; tamanho em Filtros.
- [x] `#lojaSections [data-loja-store=pkg|compactados|roms]` com contagem; `#lojaCategorias [data-loja-section]` (Jogos, Homebrew e emuladores; some em ROMs); `#lojaConsoles [data-loja-console]` (some com menos de 2). **Agora:** Loja; categoria em Filtros.
- [x] `#lojaSort`: A–Z, Z–A, Mais novos, Maior tamanho, Ordem da lista. **Agora:** Loja, Filtros.
- [x] Seleção (queue-selection.js:28-36): `#selectVisible`, `#clearSelection`, `#queueSelected`, `#selectionCount`. `#adminCatalogoAbrir` (dono). **Agora:** Loja, Filtros, Selecionar vários; o botão de baixar aparece na Loja.
- [x] Card `.media-card[data-id]` (é `<button>`): `.card-cover`, `.card-type`, `.card-info`, `.card-opcoes`, `.favorite-toggle`, `.queue-select`, `.card-transfer`; estados `queue-selected`, `transfer-active`. **Agora:** Loja; estrela na capa e botão direito ou Triângulo para as opções.
- [x] Páginas de 150: `#catalogPrevious`, `#catalogNext`, `#catalogPageLabel` (app.js:90). Trilho A–Z. **Agora:** Loja, embaixo e à esquerda.
- [x] Vazios: `#noResults`, `#emptyState`. **Agora:** Loja.
- [x] Escondidos mas **lidos pelo código**: `#catalogOptions` com `#catalogPlatform`, `#catalogContent`, `#catalogTarget`, `#catalogCategory`, `#catalogOrder`, `#multipartOnly`. **Agora:** Conteúdo, sistema emulado e jogos em partes em Loja, Filtros; o campo Console continua escondido e é comandado pelos botões.

### 2.4 Detalhes `#detailsDialog` (app.js:175-189 + cadeia de `openDetails`)
- [x] Fundo, capa, rótulo, título, ficha `.loja-ficha` (Console, Versão, Região, Disco, Tamanho, Firmware mínimo, Lançamento, Código), descrição, `.loja-fonte`. **Agora:** Loja, detalhes.
- [x] `[data-primary-download]` "Baixar no PC"; `[data-original]` "Visualizar original"; `[data-remove]` "Remover" (confirma); botões oficiais PSNES; "Buscar capa e dados" (dono → `#metadataDialog`); "Fonte da capa"; caixa `.extrair-opcao` (compactados-ui.js:16). **Agora:** Loja, detalhes.
- [x] `.grupo-opcoes` "Opções de download (N)" (catalog-sources.js:445-468): nome, PC/Torrent; tipos base, patch, dlc por cor. `.files-list [data-file]`, até 60. **Agora:** Loja, detalhes.
- [x] "Enviar ao PS4" (`[data-primary-send]`, `.send-mini`) existe e está **escondido de propósito** em shell.css:162. **Agora:** Escondido de propósito, como antes; o envio fica em Downloads, Baixados.

### 2.5 Games e ROMs `#contentPage` (188-206; retro-ui.js:152-188)
- [x] `#contentSearch`, `#contentCount`, `#contentSort` (az/za/size), `#contentFilters [data-content-filter]`; em Games, `[data-content-favorites]` + `#favoriteCount`; em ROMs, um filtro por console. **Agora:** Jogos: Estante, Todos, Games, ROMs.
- [x] `#contentEmpty`, "Nada encontrado com esse nome."; cards `.hb-card[data-hb-id]` e `.retro-card[data-retro-id]`. **Agora:** Jogos.
- [x] `#retroDialog`, item baixado (retro-ui.js:197): `[data-send]` Enviar ao PS4 por FTP, `[data-folder]`, `[data-store]` Ver na Loja. ROM (retro-ui.js:384): `[data-play]` Jogar, `[data-folder]`, ficha, ajuda. **Agora:** Jogos, abrir o jogo.

### 2.6 Favoritos `#favoritesPage` (208-219; favorites.js:85)
- [x] Só se chega pelo filtro em Games. Grupos por plataforma, `#favoritesTotal`, `#favoritesEmpty`. O card é `<article>` sem foco; só a estrela recebe teclado/controle. **Agora:** Jogos, Favoritos; o cartão agora recebe foco.

### 2.7 Downloads `#downloadsPage` (403-445; downloads.js)
- [x] Abas `[data-download-tab=progress|library|history]` (180). **Agora:** Downloads: Em andamento, Baixados, Histórico.
- [x] Torrents `#torrentQueueCards` (38-57): Erro, Extraindo, Extraído, Concluído, Pausado, Baixando, Aguardando peers; `data-torrent-action` pause/resume/open-extracted/remove; `#refreshTorrentQueue`, `#torrentQueueEmpty`. **Agora:** Downloads, Em andamento.
- [x] Fila HTTP `#desktopQueueCards` (81-103): `data-queue-action` pause/resume/cancel/archive-login. Limites: 150 itens, 3 PKG, 20 ROM. **Agora:** Downloads, Em andamento.
- [x] `#transferCard`: fase, barra, %, bytes, velocidade, tempo; `#pauseDownload`, `#cancelDownload`, `#downloadRecovery`, `#sendExtracted`. **Agora:** Virou linha em Downloads, Em andamento.
- [x] Biblioteca `#downloadLibrary` (confere se o arquivo existe; "Baixar novamente", "Ver opções de download"); histórico `#downloadHistory`, `#downloadHistoryEmpty`; `#downloadsEmpty`. **Agora:** Downloads, Baixados e Histórico.

### 2.8 Emuladores `#retroPage` (140-186; retro-ui.js)
`body.emu-mode` esconde cabeçalho e rodapé.
- [x] `#emuExit` (shell.js:280), `#retroHeading`, `#retroCount`; `#retroScan`, `#retroSources`, `#retroRefresh` ("Lendo pastas…"), `#retroOpenFolder`, `#retroPickRoot`, `#retroCredits`. **Agora:** Emuladores.
- [x] Nuvem `#cloudBar`: `#cloudDot` (busy/on/error), `#cloudTitle`, `#cloudStatusText`, `#cloudSyncNow`, `#cloudOpen`. Some em Big Picture e com console aberto. **Agora:** Emuladores.
- [x] `#emuFilters [data-console-filter]`, `#emuConsoles .console-card[data-console]` (cores inline `--c/--cg/--cs`, estado `empty`), `#retroEmpty`. **Agora:** Emuladores.
- [x] Console aberto `#emuConsoleView`: `#emuBack`, `#retroSearch`, `#emuConsoleFolder`, `#emuConsoleEmpty`, `#retroGrid`. **Agora:** Emuladores, console.
- [x] `#emuConsoleNote` (handlers 283-308): `[data-emu-open|pick|clear|site]`; `#emuReady` (PS3 `[data-ps3-fw]`, `[data-ps3-file]`, `#ps3Status`; PS2/Xbox `[data-bios-folder]`, `[data-guide]`, `[data-recheck]`); `#emuControls [data-ctl=auto|controle|teclado]`; aviso de BIOS. **Agora:** Emuladores, console.
- [x] `#scanDialog` (497-514; 323-373): `#scanChoose`, progresso + `#scanCancel`, `#scanResult`, `#scanSourceList` (`data-source-rescan|unknown|remove`, disco desligado). `#creditsDialog`. **Agora:** Emuladores.

### 2.9 Janela do jogo (retro/player.html, player.css, player.js; aberta em retro.js:349, sempre tela cheia)
- [x] Dica `#hint` some em 5 s. `#toast` próprio, 2,2 s. **Agora:** Janela do jogo.
- [x] Menu `#menu`, página principal: Continuar, Salvar estado, Carregar estado, Vídeo, Botões do controle, Teclado, Reiniciar, Sair (`data-action`, player.js:250-268). Abrir pausa o jogo e grava a SRAM. **Agora:** Jogo: Esc, Home, Select+Start ou L3+R3.
- [x] Espaços (220-248): 9, com data e miniatura; "vazio"; salvar substitui sem confirmar. **Agora:** Jogo, menu, Salvar e Carregar estado.
- [x] Vídeo (123-153): Tamanho da imagem (original, pixels inteiros, esticar), Suavização, Filtro (Nitidez 2x/4x, SABR, CRT…), Resolução interna (se o núcleo tiver), Abertura do console (PS1 com BIOS). **Agora:** Jogo, menu, Vídeo.
- [x] Botões (192-214): "Valer para" todos/este console, 12 funções com aviso de conflito, Inverter Cruz e Bola, Restaurar padrão. **Agora:** Jogo, menu, Botões do controle.
- [x] Teclado (160-180): tabela, Trocar teclas (abre painel do EmulatorJS), Voltar às teclas padrão. **Agora:** Jogo, menu, Teclado.
- [x] player.css:4 esconde a interface do EmulatorJS; player.css:32-33 + `fitGame` (82) controlam o encaixe do canvas. Não mexer sem testar jogo. **Agora:** Janela do jogo, sem mudança na regra.

### 2.10 Comunidade `#communityPage` (268-315; profile-ui.js:93-288; moderation-ui.js)
- [x] `#communityRulesOpen`, `#communityMod` + `#modBadge` (moderador), `#communityProfile`; `#communityNotice` (sem apelido). **Agora:** Comunidade, no alto.
- [x] Regras `#communityRules` + `#rulesAccept`; banido: o layout some. **Agora:** Comunidade.
- [x] Salas `#roomsOfficial`, `#roomsUser [data-room]`; criar sala `#roomCreateOpen/#roomCreateForm`; conversas `#communityConvList [data-user]`, `#communityUnread`. **Agora:** Comunidade, à esquerda.
- [x] Sala: `#roomDelete` (dono da sala), mensagens com `[data-react-open]`, `[data-report-room]`, `[data-del]`, `.react-chip`, selo MOD; `#roomForm/#roomInput` (500). As ferramentas da mensagem só aparecem com mouse em cima ou foco (styles.css:584). **Agora:** Comunidade, sala.
- [x] Privada `#chatPanel`: `#chatBack`, `#chatReport`, `#chatBlock`, `[data-report-dm]`, `#chatInput` (1000). **Agora:** Comunidade, conversa privada.
- [x] `#emojiPicker` (posição inline, profile-ui.js:223); coluna `#roomHere`, `#communityUsers`. **Agora:** Comunidade.
- [x] Estados: sem conta, silenciado, bloqueado, servidor antigo. Consulta a cada 3 s, 8/60 s e 30 s. **Agora:** Comunidade.
- [x] A página não rola: `body[data-view="comunidade"]` tem altura travada (styles.css:659-671). **Agora:** Comunidade.

### 2.11 Diálogos de conta e comunidade
- [x] `#profileDialog`: avatares, apelido, idade, favorito, cidade, bio + contador, cores, `#profileListed`, `#profileAccountId` + `#profileCopyId` (moderation-ui.js:162), `#profileAdminNote`, `#profileSave`; carregando trava os campos. **Agora:** Avatar, no alto à direita.
- [x] `#reportDialog`: motivos, `#reportNote`, `#reportSend`, `#reportStatus`. **Agora:** Comunidade, mensagem.
- [x] `#modDialog`: abas `[data-mod-tab=reports|users]`, `#modShowAll`, `#modUserSearch`, `data-mod-del|resolve|unlist|ban|mute`; motivos por `prompt()` (moderation-ui.js:152, 159). **Agora:** Comunidade, Moderação.
- [x] `#cloudDialog`: `#cloudSyncDialog`, `#cloudLogout` e `#cloudApproveForm/#cloudCode`, **único lugar para ligar um PS4 por código**. **Agora:** Ajustes, Conta Lume; também Aparelhos, Conectar por código.

### 2.12 FTP `#ftpPage` (221-264; ftp-page.js)
- [x] Conexão `#ftpmHost/#ftpmPort/#ftpmUser/#ftpmPassword/#ftpmConnect`; `#ftpmStatus[data-state]` ok/busy/erro. **Agora:** Aparelhos, FTP do PS4.
- [x] Dois painéis: atalhos, caminho, `[data-up]`, `[data-refresh]`, ordenar `[data-sort]`, duplo clique, arrastar entre painéis e do Explorer; vazio, carregando, erro. **Agora:** Aparelhos, FTP do PS4.
- [x] `[data-do]`: upload, local-mkdir, local-rename, local-trash, local-open, download, remote-mkdir, remote-rename, remote-delete (`prompt`/`confirm` nas linhas 230-246). **Agora:** Aparelhos, FTP do PS4; "Mover" é novo aqui.
- [x] Fila `#ftpQueueList [data-cancel]`, `#ftpOverwrite`, `#ftpCancelAll`, `#ftpClearDone`, `#ftpQueueSummary`. **Agora:** Downloads, Em andamento; "Substituir" no FTP.

### 2.13 Conectar PS4 `#rpPage` (317-332; rp-page.js)
- [x] `#rpHost`, `#rpSearch`, `#rpStatus`; cards com `data-rp` stream/wake/setup/setup-any; estados Ligado, Em repouso, Não encontrado, Respondeu; lista vazia; `#rpLicense`. **Agora:** Aparelhos, Conectar PS4.
- [x] Sessão: `#rpFocus`, `#rpFull`, `#rpStop`; `body.rp-full`. **`#rpStage` só marca o lugar de uma janela nativa** posicionada em pixels físicos (59-68): nada em HTML aparece por cima dela. **Agora:** Aparelhos, Conectar PS4; a imagem some enquanto há uma pergunta aberta.

### 2.14 Conectar Bartop `#btPage` (334-348; bartop-page.js)
- [x] `#btHost`, `#btProcurar`, `#btStatus`, `#btLista [data-bt]` (Conectar, Autorizar este computador); código `#btCodigo`; sessão `#btMudo`, `#btCheia`, `#btParar`, canvas `#btTela`, mensagens `#btMsg/#btTexto`; reconecta por 40 s; sair da aba encerra. **Agora:** Aparelhos, Conectar Bartop.

### 2.15 Configurações `#settingsPage` (351-401 + conteúdo movido de 689-744)
- [x] Big Picture: `#bpToggle`, `#bpAlways`, `#bpOnPad`. **Agora:** Ajustes, Big Picture.
- [x] Conta: `#accountEmail`, `#accountLogout`, `#accountRefreshDevices`, `#accountDevices [data-revoke]`, `#accountStatus`. **Agora:** Ajustes, Conta Lume.
- [x] Atualizações: `#updateCurrent`, `#updateMode`, `#updateStatus`, barra, `#updateCheckNow`, `#updateInstallNow`. **Agora:** Ajustes, Atualizações.
- [x] Downloads: `#chooseDownloadFolder`, `#clearDownloadFolder`, `#downloadFolderPath`, `#autoExtract`. **Agora:** Ajustes, Downloads.
- [x] Internet Archive: `#archiveLogin`, `#archiveLogout`, `#archiveAuthStatus`. **Agora:** Ajustes, Internet Archive.
- [x] Capas (maior parte só dono): `#gamesKey`, `#coverStats`, `#bulkMetadata`, `#stopCovers`, `#exportCatalog`, `#settingsStatus`, `#lojaCoverRun`, `#lojaCoverReport`, `#lojaOwnerOpen`, `#lojaInfoRun`, `#lojaInfoFolder`, `#catalogValidationRun`, `#catalogValidationOpen`. **Agora:** Ajustes, Catálogo e capas.
- [x] Emuladores `#emuSettings` (settings-extra.js): `[data-emuset-ctl]`, `#emuSetButtons` (`[data-btn-scope|func|act]`), `#emuSetRoot`, `[data-emuset=open-root|pick-root|open-emu|bios]`, `[data-emuset-scale]`, `[data-emuset-intro]`, duas listas `<details>`. **Agora:** Ajustes, Emuladores.
- [x] Ajuda de controle e teclado. **Agora:** Ajustes, Controle e teclado.
- [x] Escondido e exigido pelo código: Fontes (`#sourceList`, `#addSource`, `#syncDefaultSources`, `#exportPs4Catalog`, `#sourceStatus`, `#sourceCount`). **Agora:** Continuam escondidas, lidas pelo código.

### 2.16 Administração `#adminPage` (só dono; admin-ui.js:486-597)
Quem não é dono recebe aviso e volta para a Loja.
- [x] Menus: Planilha (`#admDestino`, `#admModo`, `#admImportar`, `#admExportar`, `#admExportarLoja`, `#admTrazerLoja`); Varredura (`#admEscopo`, `#admSoIncompletos`, `#admVarrer`); Capas (`#admCapasAuto`, `#admFontesCapa`); Mais (`#admHistorico`, `#admRecarregar`, `#admZerar`, confirma duas vezes); `#admParar`, `#admPublicar` (confirma com resumo). **Agora:** Administração.
- [x] Filtros `#admBusca`, `#admConsole`, `#admTipo`, `#admLimpar`, `#admLojas`, `#admSituacoes`; `#admGrupoBar/#admGrupoSair`. **Agora:** Administração.
- [x] Seleção `#admSelBar`: `#admSelTodos`, `#admJuntar`, `#admTipoSel`, `#admRemoverSel`, `#admSelLimpar`. **Agora:** Administração.
- [x] Tabela: ordenar `#admCab [data-ord]`, `#admTodos`, linhas `data-a` capa/editar/varrer/separar/remover/grupo, `.adm-loja`, `.adm-tipo`; `#admMais` + rolagem infinita; `#admMsg`, `#admResumo`. **Agora:** Administração; ordenar aparece também em janela estreita.
- [x] Diálogos Editar link (322), Capa (373), Juntar em um card (450). **Agora:** Administração.

### 2.17 Capas do dono (owner-capas.js)
- [x] `#ownerCapasDialog` (163): `#ocOrigens`, `#ocEstado`, `#ocBusca`, `#ocAutoAll`, `#ocStop`, `#ocExpDesktop`, `#ocExpPs4`, `#ocPasta`, `#ocLista [data-a]`, `#ocPrev/#ocNext`. **Agora:** Ajustes, Catálogo e capas, Abrir Capas.
- [x] `#ownerPickDialog` (124): `#ocQuery`, `#ocBuscar`, `#ocTipos`, `#ocGrade`, `#ocPc`, `#ocLink`, `#ocUsarLink`, `#ocGerar`, `#ocRemover`. `#metadataDialog`: `#gameQuery`, `#metadataResults`. **Agora:** Ajustes, Catálogo e capas, Abrir Capas, Escolher.

### 2.18 Outras sobreposições
- [x] `#toast` (2,6 s, app.js:100; o 2º argumento "erro" é ignorado: não há visual de erro), `#bpHints`, `#osk`, rodapé, janela de login do Internet Archive (main.js:244), firmware PS3 (retro.js:504). **Agora:** Todas as telas; o aviso tem cor de erro e fica por cima das janelas.
- [x] Caixas nativas `confirm/prompt`: admin-ui 185, 273, 291, 292, 308, 312, 403, 541, 560; app 188; cloud-ui 186; downloads 208; ftp-page 230, 234, 238, 246; moderation-ui 152, 159; profile-ui 239, 243, 258; shell 399. **Sem uso por controle.** **Agora:** Janela do próprio Lume no lugar das caixas do Windows, com controle.

**Permissões:** dono = `body.owner-on` + `.owner-only` (owner-capas.js:208; styles.css:741). Moderador = `account.admin` do servidor.

## 3. Teclado e controle

**App, teclado** (gamepad.js:167-188): Ctrl+Tab e Ctrl+Shift+Tab abas; F11 Big Picture; Ctrl+F busca; PageUp/PageDown letra; Esc volta; setas movem por posição na tela; Enter ativa. Backspace sai do console (retro-ui.js:408). Há outros donos das setas em app.js:128 e retro-ui.js:400.

**App, controle** (gamepad.js:196-232): A confirma (texto abre `#osk`, lista troca, barra anda), B volta, X busca (apaga no teclado), Y inverte/espaço, L1/R1 abas, L2/R2 letra, Start Big Picture, direcional/analógico com repetição 360/95 ms. Usa `body.pad-mode`. Parado enquanto o Bartop controla.
- L1/R1 percorrem Loja, Games, ROMs, Downloads, Emuladores, Comunidade, Configurações. Ficam de fora Administração, FTP, PS4, Bartop e Favoritos.
- `firstIn` prefere `.media-card,.console-card,.retro-card,.osk-key`. `back()` clica em `.dialog-close,[data-close],[data-close-details]`. O movimento ignora `.topbar`, `#letterRail`, `[hidden]`, `.ftp-table`, `.explorer-entries`, `[role=tree]`. **Trocar essas classes quebra o controle sem dar erro.**
- Voltar (shell.js:269) age em Emuladores, Favoritos, FTP e Comunidade; nada em PS4, Bartop, Administração, Downloads e Configurações. Busca (248) só em Loja, Games, ROMs e console aberto.

**Menu no jogo** (player.js:274-311): teclado Esc ou F1 abre/volta; setas, Enter/Espaço, Backspace volta. Controle: **Home (16) ou Select+Start** abre/fecha; direcional/analógico, A, B; esquerda/direita troca valores. **L3+R3 não abre o menu no player do desktop**: ali L3 e R3 são botões do jogo. Emuladores externos (PS2, PS3, Xbox…) não têm esse menu.

**L3+R3 no Bartop** (bartop-page.js:92-104): F2 envia L3+R3; no controle os botões 10/11 são repassados. Outras teclas: setas, Enter/Z, Esc/X, A, S, Q/W, 1/2, Tab, F1 toque, F11 tela cheia.

**FTP:** setas, Shift/Ctrl, Home/End, PgUp/PgDn, Enter, Backspace, Delete, F2, F5, Ctrl+A, digitar para achar. **Conectar PS4:** Esc sai da tela cheia (rp-page.js:101).

## 4. IPC

Lista completa com uso por arquivo:linha no Anexo E. Sem uso na tela: `queueActivity`, `updateDownload`, `chiakiLaunch`, `lojaCoversCancel`.
Janela do jogo (`desktop/retro-preload.js`, `window.lumeRetro`), tudo usado por player.js: info, readSram, writeSram, readState, writeState, listStates, exit, setFullscreen, setVideo, buttonsGet, buttonsSet, onFlush.

## 5. Testes

**Como rodam:** `.github/workflows/desktop.yml`, manual e só no `main`: `npm ci`, kit e capas, 21 testes `node test/…` (linhas 70-90), `npm run dist`, `tools/conferir-pacote.mjs`, publicar ou só Artifacts. Uma branch não roda esse workflow. Nenhum dos 21 abre o Electron: **o CI não vê a tela**.

**O que os testes do CI exigem da interface (texto exato no código):**

| Teste | Exige |
|---|---|
| test-admin-catalogo.js:410-467 | index.html com `<button id="openAdmin" class="nav-link owner-only" … data-view="admin"` e `<section id="adminPage" class="library-section admin-page"`; em nav.js `admin:{page:'#adminPage',tab:'admin'}` e `'#adminPage'];`; em admin-ui.js `class="adm-ord focusable" data-ord="`, `$('#admCab',dlg).onclick=`, colunas, `lumeNav?.onChange(…)`; ordem dos scripts |
| test-botoes-295.js:64-114 | player.html com `data-action="buttons"`, `#buttonsList`, botoes.js antes de player.js; textos "Valer para", "Restaurar padrão"; index.html com `retro/botoes.js` antes de `settings-extra.js` |
| test-estados-295.js:73-107 | `data-page="slots"`, `#slotsList`, estados.js antes de player.js, `data-action="slot-N"`, "Espaço 2 · vazio", `<img src="data:image/png…` |
| test-compactados-297.js:218-236 | ordem dos scripts; `C.naSecao(…)`, `C.secaoValida(`, `data-loja-store` em shell.js; corpo de `downloadDesktop`; `torrentAdd({magnet:file.url,directory,extract,`; usa `#detailsContent` |
| test-consoles-loja-298.js:93-104 | ordem dos scripts; trechos exatos do filtro em shell.js |
| test-enviar-baixado-294.js:31 | `<button class="primary-button focusable" data-send>Enviar ao PS4</button>` em retro-ui.js |
| test-fila-travada-294.js, test-archive-login-2910.js | recortam funções de downloads.js pelo nome e pela formatação |
| test-capas-dono-2910.js, test-loja-limpa-293.js | executam loja-extra.js e catalog-sources.js com DOM falso |
| test-scripts-navegador-294.js | só sintaxe dos scripts |
| test-pacote-arquivos.js | arquivos exigidos pelo processo principal precisam estar em `build.files` |

**Testes com Electron, fora do CI** (via porta de depuração): app-ui, cloud-app, comunidade-tela-260, config-230, conta, cores, dono-conta-290, emuladores, ftp-aba, ftp-ps4-real, loja-270, moderacao-260, owner-280, perfil-250, remote-play, retro, scan-app, video-240. São a melhor lista de ids usados de ponta a ponta, mas parte está velha: perfil-250 espera `[data-loja-section]` em `#lojaSections` (hoje `data-loja-store`); config-230 espera "Sincronizar todas as capas". **config-230 espera mais de 100 itens do catálogo de verdade: não rodar no PC do usuário.** ftp-ps4-real precisa de um PS4.

## 6. Dívida visual

**Três temas empilhados:** `:root` em styles.css:1 (azul) e de novo em styles.css:7 ("Desktop retro edition", ciano/roxo/rosa); shell.css ainda usa valores fixos do primeiro. styles.css:811 usa `--accent`, que nunca é definida.

**Retrô a remover ou decidir:** linhas de TV sobre a tela inteira (styles.css:8, fixo, z-index 100); brilho neon no texto (9) e em botões/cabeçalho (10-14); Consolas em rótulos e marca (9); contorno no hero (13); capa gerada por JS com paletas neon, hachura e "MEU ACERVO // PS4" (app.js:38, 139; retro-ui.js:28); player.css:5, 10. Não há fonte pixel.

**CSS repetido/conflitante:** 81 seletores em mais de um lugar (Anexo D). Piores: `.topbar` (styles 1, 10, 68, 403, 443; shell 4, 101, 168, 170), `.nav-link` (styles 1, 164, 403, 443; shell 6, 19, 125, 145, 168-170), `.card-type`, `.favorite-toggle`, `.queue-select` (styles 22-33 e 373-386), `.community-side/-here` (558, 667, 682), `.adm-row` (755, 819). density.css:7 guarda o estilo da fila de downloads. styles.css:1 é uma linha só com quase todo o tema.

**Botões FTP/PS4/Bartop:** shell.css:19 esconde abaixo de 1250 px e styles.css:447 desfaz com `!important`. Apagar só a segunda regra faz os três sumirem. Em Big Picture ficam escondidos (shell.css:122, 171) e não estão em L1/R1: **as três telas não têm entrada no Big Picture**.

**Cores fixas:** 143 hexadecimais diferentes nos três CSS; mais comuns #07101f, #50fa7b, #304a6b, #cfe3ff, #0a1424. Em JS: app.js:38, retro-ui.js:28, profile-ui.js:13.

**Estilo inline:** nenhum em index.html; em JS: app.js (2), ftp-page (1), profile-ui (3), retro-ui (3), settings-extra (2), quase todos dados (progresso, `--c`, cor do autor).

**z-index:** cards 2-3; emu-topbar 12; trilho A–Z 15 e barra de seleção da Administração 15; cabeçalho 20; emoji e menus da Administração 30; dicas 40; letra 60; aviso 99; login 100 e linhas de TV 100; teclado 200. O aviso (99) fica atrás do login (100).
- `<dialog>` com `showModal()` fica acima de tudo. `#osk` e `#toast` estão no `body`: **com diálogo aberto, o teclado do controle e os avisos ficam atrás e sem resposta** (deduzido). Atinge perfil, denúncia e código do PS4.

**Fixos que podem cobrir conteúdo:** trilho A–Z (shell 32), `.letter-flash` (40), `#osk` (83), `.bp-hints` (134), aviso (styles 1), `.adm-selbar` colada em 84 px (styles 804) enquanto o cabeçalho tem 78/74/66 px.

**Texto menor que 12 px** (abaixo de .75rem): .62rem em styles 312, 615, 721; .66rem em 179 e shell 149; .68rem em styles 1 (`.card-type`), 21, 478, 537, 622, 697, 733; .70rem em 59, 425, 567, 724 e shell 9; .72rem em 514, 582, 589, 604, 645, 723, 771, 799, 808 e shell 138; .74rem em 249, 264, 459, 611, 625, 699, 728, 752.

**Tamanho da janela:** inicial 1440x900, mínimo 960x640 (main.js). Big Picture aplica zoom de 1,1 a 2. As regras de 850 e 600 px só entram, no máximo, em casos de zoom.

**Acessibilidade:** estrela e quadradinho são `span` focáveis dentro de `<button>`; card de Favoritos sem foco.

### Recursos repetidos
- Pasta de ROMs, modo do controle e abrir emulador: em Emuladores e em Configurações. Botões e vídeo: em Configurações e no menu do jogo.
- Big Picture: cabeçalho, Configurações, F11, Start. Administração: cabeçalho e barra da Loja.
- Capas do dono: `#bulkMetadata` e `#lojaOwnerOpen`. Sair da conta: Configurações e `#cloudDialog`.
- Três formulários de login: `#loginGate`, `#cloudDialog`, `#accountInvite`.
- Quatro áreas de andamento: torrents, fila HTTP, `#transferCard`, fila FTP. Dois gerenciadores FTP.

### Parece morto ou inalcançável
- Hero, `#learnMore`, `#helpDialog`; `#importDialog`; Fontes em Configurações; `#catalogOptions`, `#toggleFilters`; `#backToCatalog`; `#retroRoot` (ninguém escreve nele); primeira `openDetails` (app.js:124).
- `lumeCovers.sync` sem botão, logo `#coverTrack/#stopCovers` não aparecem. `#accountInvite` e o login de `#cloudDialog` (o login obrigatório chega antes).
- `#ftpDialog` + `#ftpExplorer`: só por `#sendExtracted` sem PS4 configurado (catalog-tools.js:165). **O explorador antigo tem "Mover", que a aba FTP não tem**: levar antes de apagar.
- "Morto" na tela não quer dizer que pode sair do DOM: vários scripts ligam eventos a esses ids ao carregar, e um `null` interrompe o arquivo inteiro.

## 7. Rodar isolado para capturas

**Electron:** não existe em `node_modules` de nenhuma worktree vizinha; teria de vir do CI (`npm ci`), como já faz capas.yml (`npx electron .` em Windows). Nada foi instalado.

**Receita para CI (job novo, dados inventados):**
1. `npm ci` em `desktop/`.
2. Subir `cloud/server.js` local com `PORT`, `LUME_DB=<pasta temporária>` e `LUME_SESSION_SECRET=<qualquer>`; criar contas `@teste.invalid`. Modelo pronto: `desktop/test/test-perfil-250.js`.
3. Abrir `electron . --remote-debugging-port=9370` com:
   - `LUME_HOMEBREW_USER_DATA=<perfil vazio>` (main.js:36)
   - `LUME_CATALOGO_TESTE=<json com lista inventada>` (main.js:445): nesse modo o app não carrega fontes nem catálogo de verdade
   - `LUME_API_URL=http://127.0.0.1:<porta>` (cloud-sync.js:39): **sem isso usa o servidor de produção**
   - `LUME_CONVITE_CONTA=0`; `LUME_UPDATE_MANIFEST` para um endereço local
4. `<perfil>/owner.json` com `{}` mostra as telas de dono. Sem ele, usuário comum. Moderador: `LUME_ADMIN_IDS` no servidor local.
5. Por CDP: `window.desktop.cloudLogin(...)`, `window.lumeNav.show('loja')`, `Emulation.setDeviceMetricsOverride` (960x640, 1366x768, 1440x900, 1920x1080) e `Page.captureScreenshot`.

**Cuidado, o perfil isolado não isola tudo:** a biblioteca fica em `Documentos\Lume Games Data` (main.js:65-71), ignora `LUME_HOMEBREW_USER_DATA`, e o app cria pastas e lê ROMs dali. Em PC de usuário, gravar antes `<perfil>/retro/config.json` com `{"romRoot":"<pasta temporária>"}` (retro.js:50-58). Mesmo assim, baixar algo usa `Documentos` e torrent sem pasta usa `Downloads\Lume`. Por isso o CI é o lugar certo.

**Alternativa sem Electron:** abrir `app/index.html` num navegador com `window.desktop` simulado antes dos scripts. Sem `cloudStatus`, o login se abre sozinho (shell.js:374). Serve para layout; não para player, PS4 e Bartop. Não testado. O simulado precisa devolver uma lista em `readTestCatalog`, senão o app tenta ler o catálogo.

## 8. Não determinado
- Comportamento visual real: nada foi executado. Sobreposições e contraste precisam de captura.
- Se o teclado na tela fica mesmo inacessível com diálogo aberto.
- Se alguém já relatou a falha de download da 2.9.12; a conclusão vem só do código.
- Comportamento da janela nativa do PS4 com zoom do Windows diferente de 100%.

> Nos anexos, "nenhuma referência em JS" quer dizer sem uso pelo id: abas são ligadas por `.nav-link[data-view]`, títulos por aria-labelledby, outros só por CSS. O id ainda pode ser usado por testes.

## Anexo A. Todos os ids de index.html e onde o JS os usa

Gerado por leitura do código (não inclui default-sources.js). A coluna JS mostra até 6 linhas por arquivo; quem liga o evento está entre elas.

| id | elemento | linha | rótulo/texto | JS |
|---|---|---|---|---|
| loginGate | section | 15 |  | gamepad.js:22,28,115 ; shell.js:321 |
| gateTitle | h1 | 19 | Entre na sua conta Lume | **nenhuma referência em JS** |
| gateIntro | p | 20 | É a mesma conta do PS4. Você entra uma vez neste PC e seus s | **nenhuma referência em JS** |
| gateLoading | div | 21 |  | shell.js:326 |
| gateBody | div | 22 | [hidden] | shell.js:326 |
| gateForm | form | 27 |  | shell.js:346 |
| gateEmail | input | 28 | type=email | shell.js:330,348,349 |
| gatePassword | input | 29 | type=password | gamepad.js:115 ; shell.js:330,340,348,350,356 |
| gateConfirmField | label | 30 | Repita a senha · [hidden] | gamepad.js:115 ; shell.js:339 |
| gatePassword2 | input | 30 | type=password | gamepad.js:115 ; shell.js:351,356 |
| gateSubmit | button | 31 | Entrar · type=submit | shell.js:341,352 |
| gateMessage | div | 33 |  | shell.js:344 |
| openContent | button | 49 | Games · type=button | **nenhuma referência em JS** |
| openRoms | button | 50 | ROMs · type=button | **nenhuma referência em JS** |
| openDownloads | button | 51 | Downloads ● · type=button | downloads.js:255,256,430 ; nav.js:43 |
| downloadIndicator | span | 51 | ● · aria: Transferência em andamento · [hidden] | downloads.js:85,350,373 |
| openRetro | button | 52 | Emuladores · type=button | **nenhuma referência em JS** |
| openCommunity | button | 53 | Comunidade · type=button | **nenhuma referência em JS** |
| communityBadge | span | 53 | [hidden] | profile-ui.js:96 |
| openSettings | button | 54 | Configurações · type=button | catalog-tools.js:96 ; catalog-sources.js:193 ; cloud-ui.js:199 |
| openAdmin | button | 55 | Administração · type=button · [dono] | **nenhuma referência em JS** |
| bigPictureBtn | button | 59 | Big Picture · type=button | shell.js:414,426 |
| updatePill | button | 60 | type=button · [hidden] | shell.js:378 |
| openFtp | button | 61 | FTP do PS4 FTP | app.js:138,191 ; ftp-page.js:28 ; nav.js:44,81 |
| openChiaki | button | 62 | Conectar PS4 PS4 | rp-page.js:77,82 ; nav.js:45,83 |
| openBartop | button | 63 | Conectar Bartop Bartop | nav.js:46,84 |
| searchToggle | button | 64 | aria: Pesquisar (Quadrado no controle · Ctrl+F) | app.js:126 ; downloads.js:438 ; catalog-tools.js:70 ; shell.js:263 |
| accountChip | button | 68 | aria: Seu perfil · type=button | profile-ui.js:26,277 ; shell.js:334,375 |
| accountAvatar | span | 68 |  | profile-ui.js:24 |
| accountChipText | em | 68 | [hidden] | shell.js:333 |
| inicio | main | 72 |  | downloads.js:253 ; nav.js:10,23 |
| hero | section | 73 |  | **nenhuma referência em JS** |
| learnMore | button | 79 | Como funciona | app.js:126 |
| library | section | 89 |  | app.js:94,126 ; downloads.js:183,188,199,259 ; nav.js:61 |
| catalogKicker | span | 91 | LOJA | shell.js:138 |
| catalogHeading | h2 | 91 | Loja | shell.js:139 |
| searchBox | label | 93 |  | app.js:5 |
| searchInput | input | 95 | aria: Buscar por nome · dica: Buscar por nome · type=search | app.js:5 ; nav.js:24 ; shell.js:252 |
| itemCount | span | 97 | 0 itens | app.js:5 |
| cardSize | input | 100 | aria: Tamanho dos cards · type=range | app.js:7 |
| cardSizeValue | output | 101 | 205px | app.js:7 |
| lojaToolbar | div | 105 |  | shell.js:77,79 ; admin-ui.js:594 |
| lojaSections | div | 106 | aria: Seções da Loja | shell.js:128,148,151 |
| lojaSort | select | 107 | aria: Ordenar | shell.js:69 |
| toggleFilters | button | 108 | Mais filtros · type=button | shell.js:80,104 |
| catalogSummary | p | 110 | 0 itens | catalog-sources.js:366 |
| catalogOptions | div | 111 | [hidden] | shell.js:79,80,104 |
| catalogPlatform | select | 112 |  | app.js:70 ; catalog-sources.js:282 |
| contentFilterLabel | label | 113 | Conteúdo Todos | **nenhuma referência em JS** |
| catalogContent | select | 113 |  | app.js:70 ; catalog-sources.js:283 |
| emulatorFilterLabel | label | 114 | Sistema emulado Todos · [hidden] | catalog-sources.js:310 |
| catalogTarget | select | 114 |  | app.js:71 ; catalog-sources.js:284 |
| catalogCategory | select | 115 |  | catalog-tools.js:30 |
| catalogOrder | select | 116 |  | app.js:71 ; catalog-tools.js:30 ; shell.js:68 |
| multipartOnly | input | 117 | type=checkbox | app.js:71 ; catalog-tools.js:30 |
| selectVisible | button | 119 | Selecionar visíveis · type=button | queue-selection.js:28 |
| clearSelection | button | 120 | Limpar seleção · type=button | queue-selection.js:29 |
| queueSelected | button | 121 | Baixar selecionados · type=button | queue-selection.js:30 |
| selectionCount | span | 122 | 0 selecionados | queue-selection.js:12 |
| noResults | p | 125 | Nenhum item corresponde à busca e aos filtros. · [hidden] | catalog-tools.js:51 |
| emptyState | div | 126 |  | app.js:5 |
| grid | div | 131 |  | app.js:5,128 ; queue-selection.js:5,37 ; favorites.js:60,100 ; shell.js:201,226,245 ; loja-extra.js:143 |
| catalogPages | nav | 132 | aria: Páginas do catálogo · [hidden] | app.js:81 |
| catalogPrevious | button | 133 | Anterior · type=button | app.js:83,90 |
| catalogPageLabel | span | 134 |  | app.js:82 |
| catalogNext | button | 135 | Próxima · type=button | app.js:84,90 |
| retroPage | section | 140 | [hidden] | retro-ui.js:409 ; nav.js:15,23 |
| emuExit | button | 142 | ‹ Sair do modo emulação · type=button | shell.js:280,282 |
| emuKicker | span | 147 | EMULADORES | retro-ui.js:63,116 |
| retroHeading | h2 | 147 | Emuladores | retro-ui.js:64,117 |
| emuIntro | p | 147 | Escolha um console para ver e jogar os seus backups aqui mes | retro-ui.js:65,119 |
| retroCount | span | 149 | 0 jogos | retro-ui.js:66,118 |
| retroScan | button | 153 | Escanear pasta ou disco · type=button | retro-ui.js:359 |
| retroSources | button | 154 | Pastas escaneadas · type=button | retro-ui.js:329,360 |
| retroRefresh | button | 155 | Atualizar biblioteca · type=button | retro-ui.js:216,271 |
| retroOpenFolder | button | 156 | Abrir pasta das ROMs · type=button | retro-ui.js:275 |
| retroPickRoot | button | 157 | Trocar pasta · type=button | retro-ui.js:279 |
| retroCredits | button | 158 | Créditos das fotos · type=button | retro-ui.js:310 |
| retroRoot | span | 159 |  | **nenhuma referência em JS** |
| cloudBar | div | 161 |  | **nenhuma referência em JS** |
| cloudDot | span | 162 | [hidden] | cloud-ui.js:21 |
| cloudTitle | strong | 163 | Saves na nuvem | cloud-ui.js:32 |
| cloudStatusText | span | 163 | Entre na conta Lume (a mesma do PS4) para levar seus saves e | cloud-ui.js:33 |
| cloudSyncNow | button | 164 | Sincronizar agora · type=button · [hidden] | cloud-ui.js:23,24,137 |
| cloudOpen | button | 165 | Conta Lume · type=button | cloud-ui.js:26,149 |
| retroEmpty | div | 167 | [hidden] | retro-ui.js:67,121 |
| emuFilters | div | 173 | aria: Mostrar consoles | retro-ui.js:71,122,131,281 |
| emuConsoles | div | 174 | aria: Consoles | retro-ui.js:9 ; shell.js:287 |
| emuConsoleView | div | 175 | [hidden] | retro-ui.js:9 |
| emuBack | button | 177 | ‹ Consoles · type=button | retro-ui.js:134,278 ; shell.js:288 |
| emuConsoleInfo | span | 178 |  | retro-ui.js:120 |
| retroSearch | input | 179 | aria: Buscar jogo · dica: Buscar jogo · type=search | retro-ui.js:9 ; nav.js:24 ; shell.js:255 |
| emuConsoleFolder | button | 180 | Abrir pasta · type=button | retro-ui.js:277 |
| emuConsoleNote | div | 182 | [hidden] | retro-ui.js:87,283 |
| emuConsoleEmpty | p | 183 | [hidden] | retro-ui.js:124 |
| retroGrid | div | 184 |  | retro-ui.js:8 ; favorites.js:64,100 ; shell.js:180,245 |
| contentPage | section | 188 | [hidden] | nav.js:11,12,23,102 |
| contentKicker | span | 190 | GAMES | retro-ui.js:176 |
| contentHeading | h2 | 190 | Games | retro-ui.js:177 |
| contentIntro | p | 190 | O que você já baixou da Loja. | retro-ui.js:178 |
| contentSearch | input | 192 | aria: Buscar nos seus conteúdos · dica: Buscar · type=search | retro-ui.js:10 ; nav.js:24 ; shell.js:253 |
| contentCount | span | 193 | 0 itens | retro-ui.js:179 |
| contentFilters | div | 197 | aria: Seções | retro-ui.js:10 |
| contentSort | select | 198 | aria: Ordenar | retro-ui.js:163,374 |
| contentEmpty | div | 200 | [hidden] | retro-ui.js:181,182 |
| contentGrid | div | 205 |  | retro-ui.js:10 ; favorites.js:67,70,100 ; shell.js:179,245 |
| favoritesPage | section | 208 | [hidden] | favorites.js:45 ; nav.js:13,23 |
| favoritesHeading | h2 | 210 | Favoritos | **nenhuma referência em JS** |
| favoritesTotal | span | 211 | 0 itens | favorites.js:86 |
| favoritesEmpty | div | 213 | [hidden] | favorites.js:86 |
| favoritesGroups | div | 218 |  | favorites.js:86 |
| ftpPage | section | 221 | [hidden] | ftp-page.js:252 ; nav.js:17,23 |
| ftpHeading | h2 | 223 | FTP do PS4 | **nenhuma referência em JS** |
| ftpConnectForm | form | 225 |  | ftp-page.js:203 |
| ftpmHost | input | 226 | dica: 192.168.0.120 | ftp-page.js:26,27,31 |
| ftpmPort | input | 227 |  | ftp-page.js:26,27 |
| ftpmUser | input | 228 |  | ftp-page.js:26,27 |
| ftpmPassword | input | 229 | type=password | ftp-page.js:26,27 |
| ftpmConnect | button | 230 | Conectar · type=submit | ftp-page.js:32,40 |
| ftpmStatus | span | 231 | Desconectado | ftp-page.js:28 |
| ftpLocalPlaces | div | 235 |  | ftp-page.js:284,287 |
| ftpLocalPath | input | 236 | aria: Pasta do PC | ftp-page.js:20 |
| ftpLocalTable | div | 237 |  | ftp-page.js:20 |
| ftpLocalInfo | span | 244 |  | ftp-page.js:20 |
| ftpRemotePlaces | div | 248 |  | ftp-page.js:285,288 |
| ftpRemotePath | input | 249 | aria: Pasta do PS4 | ftp-page.js:20 |
| ftpRemoteTable | div | 250 |  | ftp-page.js:20 |
| ftpRemoteInfo | span | 256 |  | ftp-page.js:20 |
| ftpOverwrite | input | 261 | type=checkbox | ftp-page.js:207 |
| ftpQueueSummary | span | 261 |  | ftp-page.js:262 |
| ftpCancelAll | button | 261 | Cancelar tudo · type=button | ftp-page.js:278 |
| ftpClearDone | button | 261 | Limpar concluídas · type=button | ftp-page.js:279 |
| ftpQueueList | div | 262 |  | ftp-page.js:259,277 |
| communityPage | section | 268 | [hidden] | nav.js:20,23 ; profile-ui.js:254 ; moderation-ui.js:30,53 |
| communityHeading | h2 | 270 | Comunidade | **nenhuma referência em JS** |
| communityRulesOpen | button | 272 | Regras · type=button | moderation-ui.js:63 |
| communityMod | button | 273 | Moderação · type=button · [hidden] | moderation-ui.js:18,137 |
| modBadge | span | 273 | [hidden] | moderation-ui.js:94,114 |
| communityProfile | button | 274 | Meu perfil · type=button | profile-ui.js:263 |
| communityNotice | div | 277 | [hidden] | profile-ui.js:102 |
| communityRules | section | 279 | [hidden] | moderation-ui.js:34,48,56,64 |
| rulesHeading | h3 | 280 | Regras da Comunidade | moderation-ui.js:49 |
| rulesList | ol | 281 |  | moderation-ui.js:49,50,51 |
| rulesAccept | button | 283 | Li e aceito as regras · type=button | moderation-ui.js:42,49,50,54,55 |
| roomsOfficial | div | 288 |  | profile-ui.js:110,115 |
| roomCreateOpen | button | 289 | + Criar sala · type=button | profile-ui.js:246 |
| roomCreateForm | form | 290 | [hidden] | profile-ui.js:246,247,248,250 |
| roomCreateName | input | 290 | dica: Nome da sala | profile-ui.js:246,249,250,253 |
| roomCreateTopic | input | 290 | dica: Tema (opcional) | profile-ui.js:249,250,253 |
| roomCreateCancel | button | 290 | Cancelar · type=button | profile-ui.js:247 |
| roomsUser | div | 291 |  | profile-ui.js:116 |
| communityUnread | span | 292 | [hidden] | profile-ui.js:96 |
| communityConvList | div | 293 |  | profile-ui.js:172 |
| roomPanel | section | 296 | aria: Sala | profile-ui.js:185,207 |
| roomName | strong | 297 | Geral | profile-ui.js:129 |
| roomTopic | small | 297 |  | profile-ui.js:129 |
| roomDelete | button | 297 | Apagar sala · type=button · [hidden] | profile-ui.js:129,242 |
| roomMessages | div | 298 |  | profile-ui.js:130,146,149,155,269 |
| roomForm | form | 299 |  | profile-ui.js:233 |
| roomInput | textarea | 299 | dica: Mensagem para a sala… (Enter envia, Shift+Enter pula linha) | profile-ui.js:151,154,235 ; moderation-ui.js:24,26 |
| chatPanel | section | 301 | aria: Conversa privada · [hidden] | profile-ui.js:185,207 |
| chatBack | button | 302 | ‹ · type=button | profile-ui.js:236 |
| chatAvatar | span | 302 |  | profile-ui.js:186 |
| chatName | strong | 302 |  | profile-ui.js:187 |
| chatMeta | small | 302 |  | profile-ui.js:187 |
| chatReport | button | 302 | Denunciar · type=button | moderation-ui.js:68 |
| chatBlock | button | 302 | Bloquear · type=button | profile-ui.js:200,237,238 |
| chatMessages | div | 303 |  | profile-ui.js:177,184,212 |
| chatForm | form | 304 |  | profile-ui.js:234 |
| chatInput | textarea | 304 | dica: Escreva uma mensagem… (Enter envia, Shift+Enter pula linha) | profile-ui.js:189,201,202,209,235 ; moderation-ui.js:24 |
| emojiPicker | div | 306 | aria: Emojis · [hidden] | profile-ui.js:216,231 |
| roomHereCount | span | 309 |  | profile-ui.js:133 |
| roomHere | div | 310 |  | profile-ui.js:134 |
| usersCount | span | 311 |  | profile-ui.js:166 |
| communityUsers | div | 312 |  | profile-ui.js:167,168 |
| rpPage | section | 317 | [hidden] | nav.js:18,23 |
| rpHeading | h2 | 319 | Conectar PS4 | **nenhuma referência em JS** |
| rpBar | form | 321 |  | rp-page.js:75,81,98 |
| rpHost | input | 322 | dica: 192.168.0.120 | rp-page.js:22,29,110 |
| rpSearch | button | 323 | Procurar PS4 · type=submit | rp-page.js:24,31 |
| rpStatus | span | 324 | Procure o PS4 na rede. | rp-page.js:16 |
| rpConsoles | div | 326 |  | rp-page.js:11 |
| rpSession | div | 327 | [hidden] | rp-page.js:11 |
| rpSessionTitle | strong | 328 | PS4 | rp-page.js:76 |
| rpSessionState | span | 328 |  | rp-page.js:76,90,91 |
| rpFocus | button | 328 | Teclado no PS4 · type=button | rp-page.js:96 |
| rpFull | button | 328 | Tela cheia · type=button | rp-page.js:86,95 |
| rpStop | button | 328 | Encerrar · type=button | rp-page.js:94 |
| rpStage | div | 329 |  | rp-page.js:3,11 |
| rpStageText | span | 329 | Abrindo… | rp-page.js:76 |
| rpLicense | button | 331 | Licença e código-fonte · type=button | rp-page.js:97 |
| btPage | section | 334 | [hidden] | nav.js:19,23 |
| btHeading | h2 | 336 | Conectar Bartop | **nenhuma referência em JS** |
| btBarra | form | 338 |  | bartop-page.js:26,28,122 |
| btHost | input | 339 | dica: 192.168.0.50 | bartop-page.js:13 |
| btProcurar | button | 340 | Procurar Bartop · type=submit | bartop-page.js:12,14 |
| btStatus | span | 341 | Procure o Bartop na rede. | bartop-page.js:8 |
| btLista | div | 343 |  | bartop-page.js:6 |
| btSessao | div | 344 | [hidden] | bartop-page.js:6 |
| btMudo | button | 345 | Tirar o som · type=button | bartop-page.js:121 |
| btCheia | button | 345 | Tela cheia · type=button | bartop-page.js:118,120 |
| btParar | button | 345 | Encerrar · type=button | bartop-page.js:119 |
| btPalco | div | 346 |  | bartop-page.js:6 |
| btTela | canvas | 346 | [hidden] | bartop-page.js:6 |
| btMsg | div | 346 |  | bartop-page.js:6 |
| btTexto | span | 346 | Abrindo… | bartop-page.js:9 |
| btCodigo | strong | 346 | [hidden] | bartop-page.js:26,36,42 |
| adminPage | section | 350 | [hidden] | nav.js:21,23 ; admin-ui.js:488,489 |
| settingsPage | section | 351 | [hidden] | nav.js:16,23 |
| settingsHeading | h2 | 353 | Configurações | **nenhuma referência em JS** |
| settingsColumns | div | 355 |  | **nenhuma referência em JS** |
| settingsColLeft | div | 356 |  | shell.js:304 |
| bigPictureSettings | section | 357 |  | **nenhuma referência em JS** |
| bpHeading | h3 | 358 | Modo Big Picture | **nenhuma referência em JS** |
| bpToggle | button | 360 | Entrar no Big Picture · type=button | shell.js:415,427 |
| bpAlways | input | 361 | type=checkbox | shell.js:428,430 |
| bpOnPad | input | 362 | type=checkbox | shell.js:429,431 |
| updateSettings | section | 364 |  | shell.js:310 |
| updateHeading | h3 | 365 | Atualizações | **nenhuma referência em JS** |
| updateCurrent | strong | 366 | — | shell.js:382 |
| updateMode | span | 366 |  | shell.js:383 |
| updateStatus | p | 367 | O Lume procura atualizações sozinho ao abrir. | shell.js:384,387,404 |
| updateTrack | div | 368 | [hidden] | shell.js:386 |
| updateBar | div | 368 |  | shell.js:386 |
| updateCheckNow | button | 369 | Procurar agora · type=button | shell.js:389,404 |
| updateInstallNow | button | 369 | Reiniciar e atualizar · type=button · [hidden] | shell.js:388,403 |
| settingsColRight | div | 372 |  | shell.js:304 |
| emuSettings | section | 374 |  | settings-extra.js:8 ; shell.js:314 |
| emuSettingsHeading | h3 | 375 | Emuladores | **nenhuma referência em JS** |
| emuSetControls | div | 378 |  | settings-extra.js:32 |
| emuSetPad | p | 379 |  | settings-extra.js:33 |
| emuSetButtons | div | 382 |  | settings-extra.js:38,58,63 |
| emuSetRoot | p | 384 | — | settings-extra.js:72 |
| emuSetExternal | details | 386 |  | **nenhuma referência em JS** |
| emuSetExternalCount | span | 386 |  | settings-extra.js:75 |
| emuSetExternalRows | div | 386 |  | settings-extra.js:70,76 |
| emuSetCores | details | 387 |  | **nenhuma referência em JS** |
| emuSetCoresCount | span | 387 |  | settings-extra.js:75 |
| emuSetCoresRows | div | 387 |  | settings-extra.js:82 |
| controlsHeading | h3 | 390 | Controle e teclado | shell.js:304 |
| downloadsPage | section | 403 | [hidden] | downloads.js:254,378 ; nav.js:14,23,93 |
| downloadsHeading | h2 | 405 | Downloads | **nenhuma referência em JS** |
| backToCatalog | button | 406 | Voltar ao catálogo · type=button · [hidden] | downloads.js:256,434 |
| downloadProgressPanel | div | 413 |  | downloads.js:182 |
| torrentQueueSection | section | 414 |  | **nenhuma referência em JS** |
| torrentQueueHeading | h3 | 415 | Fila de torrents | **nenhuma referência em JS** |
| refreshTorrentQueue | button | 415 | Atualizar · type=button | downloads.js:61 |
| torrentQueueEmpty | p | 416 | Nenhum torrent na fila. | downloads.js:39 |
| torrentQueueCards | div | 417 |  | downloads.js:39,60 |
| downloadsEmpty | p | 419 | Seus downloads e envios ao PS4 aparecem aqui. | downloads.js:84,177 |
| desktopQueueCards | section | 420 |  | downloads.js:82,154 |
| transferCard | article | 421 | [hidden] | downloads.js:84,177,349,375 ; catalog-tools.js:178 |
| transferTitle | h3 | 422 |  | downloads.js:354 ; catalog-tools.js:179 |
| transferSource | p | 423 | [hidden] | downloads.js:297 |
| transferPhase | p | 424 |  | downloads.js:355,374,386,413 ; catalog-tools.js:180 |
| transferTrack | div | 425 | aria: Progresso da etapa | downloads.js:264 |
| transferBar | div | 425 |  | downloads.js:269,272 |
| transferPercent | strong | 426 |  | downloads.js:274 |
| transferBytes | span | 426 |  | downloads.js:275 |
| transferSpeed | span | 426 |  | downloads.js:358,423 |
| transferEta | span | 426 |  | downloads.js:358,424 |
| pauseDownload | button | 427 | Pausar · type=button | downloads.js:386,387,389 |
| cancelDownload | button | 427 | Cancelar download · type=button | downloads.js:388 |
| downloadRecovery | div | 428 | [hidden] | downloads.js:352,353 ; catalog-tools.js:217 |
| extractedActions | div | 429 | [hidden] | downloads.js:351 ; catalog-tools.js:155 |
| sendExtracted | button | 430 | Enviar extraídos ao PS4 · type=button | catalog-tools.js:165 |
| downloadLibraryPanel | section | 434 | [hidden] | downloads.js:183 |
| downloadLibraryStatus | p | 435 |  | downloads.js:214 |
| downloadLibrary | ul | 436 |  | downloads.js:214 |
| downloadHistoryPanel | section | 438 | [hidden] | downloads.js:184 |
| downloadHistoryEmpty | p | 439 | Nenhuma transferência concluída ou interrompida. | downloads.js:176 |
| downloadHistorySection | div | 440 | [hidden] | downloads.js:175 |
| downloadHistory | ul | 442 |  | downloads.js:163 |
| importDialog | dialog | 452 |  | app.js:5 |
| importForm | form | 453 |  | app.js:5 |
| archiveInput | input | 460 | dica: URL do Archive ou do JSON no GitHub | app.js:5 |
| importStatus | div | 468 |  | app.js:5 |
| importButton | button | 469 | Ler metadados | app.js:5 |
| cloudDialog | dialog | 474 |  | cloud-ui.js:7 |
| cloudLoginForm | form | 480 |  | cloud-ui.js:34,133 |
| cloudEmail | input | 481 | type=email | cloud-ui.js:37,107 |
| cloudPassword | input | 482 | type=password | cloud-ui.js:107,113 |
| cloudLogin | button | 483 | Entrar · type=submit | cloud-ui.js:109 |
| cloudRegister | button | 483 | Criar conta · type=button | cloud-ui.js:109,134 |
| cloudConnected | div | 485 | [hidden] | cloud-ui.js:35 |
| cloudWho | strong | 486 |  | cloud-ui.js:36 |
| cloudSyncDialog | button | 487 | Sincronizar agora · type=button | cloud-ui.js:25,136 |
| cloudLogout | button | 487 | Sair da conta · type=button | cloud-ui.js:135 ; shell.js:372 |
| cloudApproveForm | form | 490 |  | cloud-ui.js:138 |
| cloudCode | input | 490 | aria: Código do aparelho · dica: ABC123 | cloud-ui.js:140,148,151 |
| cloudMessage | div | 492 |  | cloud-ui.js:7 |
| scanDialog | dialog | 497 |  | retro-ui.js:324 |
| scanChoose | button | 503 | Escolher pasta ou disco e escanear · type=button | retro-ui.js:345,353,361 |
| scanProgress | div | 504 | [hidden] | retro-ui.js:345,353 |
| scanProgressText | p | 506 |  | retro-ui.js:346,356 |
| scanCancel | button | 507 | Cancelar · type=button | retro-ui.js:362 |
| scanResult | div | 509 | [hidden] | retro-ui.js:336,345,352,370 |
| scanSourceList | ul | 512 |  | retro-ui.js:328,364 |
| creditsDialog | dialog | 516 |  | retro-ui.js:318,321 |
| creditsList | ul | 522 |  | retro-ui.js:311,320 |
| retroDialog | dialog | 526 |  | retro-ui.js:8 |
| retroDetails | div | 527 |  | retro-ui.js:8 |
| detailsDialog | dialog | 529 |  | app.js:5 ; loja-extra.js:149 ; compactados-ui.js:36 |
| detailsContent | div | 530 |  | app.js:5 ; loja-extra.js:212 ; compactados-ui.js:20 |
| helpDialog | dialog | 533 |  | app.js:126 |
| ftpDialog | dialog | 547 |  | app.js:135 |
| ftpForm | form | 548 |  | app.js:135 |
| ftpHost | input | 554 | dica: 192.168.0.120 | app.js:137,138 |
| ftpPort | input | 555 |  | app.js:137,138 |
| ftpUser | input | 556 |  | app.js:137,138 |
| ftpPassword | input | 557 | type=password | app.js:137,138 |
| ftpPath | input | 558 |  | app.js:137,138 |
| ftpStatus | div | 560 |  | app.js:139 |
| testFtp | button | 562 | Testar conexão | app.js:192 |
| saveFtp | button | 563 | Salvar configuração | app.js:193 |
| browseFtp | button | 565 | Salvar e abrir Explorador · type=button | ftp-ui.js:404 |
| ftpExplorer | dialog | 569 |  | ftp-ui.js:5 |
| ftpExplorerTitle | h2 | 571 | Explorador do PS4 | **nenhuma referência em JS** |
| explorerDefault | p | 571 |  | ftp-ui.js:13 |
| explorerSettings | button | 573 | Configuração FTP · type=button | ftp-ui.js:13 |
| explorerClose | button | 574 | Fechar · type=button | ftp-ui.js:13 |
| explorerUp | button | 578 | Subir · type=button | ftp-ui.js:7 |
| explorerRefresh | button | 579 | Atualizar · type=button | ftp-ui.js:7 |
| explorerDefaultJump | button | 580 | Pasta padrão · type=button | ftp-ui.js:7 |
| explorerAddressForm | form | 581 |  | ftp-ui.js:8 |
| explorerAddress | input | 581 | aria: Caminho do PS4 | ftp-ui.js:8 |
| explorerTree | div | 584 |  | ftp-ui.js:8 |
| explorerUpload | button | 587 | Enviar arquivos do PC · type=button | ftp-ui.js:9 |
| explorerDownload | button | 588 | Baixar no PC · type=button | ftp-ui.js:9 |
| explorerMkdir | button | 589 | Nova pasta · type=button | ftp-ui.js:9 |
| explorerRename | button | 590 | Renomear · type=button | ftp-ui.js:10 |
| explorerMove | button | 591 | Mover · type=button | ftp-ui.js:10 |
| explorerRemove | button | 592 | Excluir · type=button | ftp-ui.js:10 |
| explorerEditForm | form | 594 | [hidden] | ftp-ui.js:11 |
| explorerEditLabel | label | 595 |  | ftp-ui.js:11 |
| explorerEditValue | input | 596 |  | ftp-ui.js:11 |
| explorerEditCancel | button | 598 | Cancelar · type=button | ftp-ui.js:12 |
| explorerStatus | p | 600 |  | ftp-ui.js:12 |
| explorerEntries | div | 601 |  | ftp-ui.js:12 |
| accountInvite | dialog | 606 |  | cloud-ui.js:8 |
| inviteTitle | h2 | 610 | Salve suas coisas na nuvem | **nenhuma referência em JS** |
| inviteForm | form | 621 |  | cloud-ui.js:89 |
| inviteEmail | input | 622 | type=email | cloud-ui.js:66,74,75 |
| invitePassword | input | 623 | type=password | cloud-ui.js:56,66,74,76,82 |
| inviteConfirmField | label | 624 | Repita a senha · [hidden] | cloud-ui.js:55 |
| invitePassword2 | input | 624 | type=password | cloud-ui.js:77,82 |
| inviteSubmit | button | 625 | Entrar · type=submit | cloud-ui.js:57,81 |
| inviteLater | button | 625 | Agora não · type=button | cloud-ui.js:90 |
| inviteNever | input | 627 | type=checkbox | cloud-ui.js:63,70 |
| inviteMessage | div | 628 |  | cloud-ui.js:8 |
| toast | div | 633 |  | app.js:5 ; shell.js:323 |
| bpHints | div | 634 | [hidden] | profile-ui.js:283 |
| reportDialog | dialog | 639 |  | moderation-ui.js:71 |
| reportForm | form | 640 |  | **nenhuma referência em JS** |
| reportHeading | h2 | 642 | O que aconteceu? | **nenhuma referência em JS** |
| reportWhat | p | 643 |  | moderation-ui.js:74 |
| reportReasons | div | 644 | aria: Motivo | moderation-ui.js:75,83 |
| reportNote | textarea | 645 | dica: Conte rapidinho o que houve | moderation-ui.js:76,83 |
| reportStatus | p | 647 |  | moderation-ui.js:76,86 |
| reportSend | button | 648 | Enviar denúncia · type=button | moderation-ui.js:80,81 |
| modDialog | dialog | 653 |  | moderation-ui.js:91 |
| modHeading | h2 | 656 | Painel de moderação | **nenhuma referência em JS** |
| modOpenCount | span | 657 |  | moderation-ui.js:94,114 |
| modShowAll | input | 657 | type=checkbox | moderation-ui.js:113,122,140 |
| modReports | div | 658 |  | moderation-ui.js:111,115,123,134 |
| modUsersBox | div | 659 | [hidden] | moderation-ui.js:134 |
| modUserSearch | input | 659 | dica: Buscar pelo apelido · type=search | moderation-ui.js:127,141,142 |
| modUsers | div | 659 |  | moderation-ui.js:128,129 |
| modStatus | p | 660 |  | moderation-ui.js:136,144 |
| profileDialog | dialog | 665 |  | profile-ui.js:41 |
| profileForm | form | 666 |  | profile-ui.js:56 |
| profilePreview | span | 668 |  | profile-ui.js:44,45 |
| profileHeading | h2 | 668 | Como você aparece no Lume | **nenhuma referência em JS** |
| profileWho | p | 668 |  | profile-ui.js:72 |
| avatarGallery | div | 670 | aria: Avatares | profile-ui.js:46,52,56,76,78 |
| profileNickname | input | 672 | dica: Como quer ser chamado | profile-ui.js:73,76,83,84 |
| profileAge | input | 673 | type=number | profile-ui.js:73,85 |
| profileFavorite | select | 674 |  | profile-ui.js:54,73,86 |
| profileCity | input | 675 |  | profile-ui.js:74,86 |
| profileBio | textarea | 676 | dica: Uma frase sobre você, seus jogos preferidos… | profile-ui.js:48,74,80,86 |
| profileBioCount | small | 676 |  | profile-ui.js:48 |
| profileColors | div | 679 | aria: Cor do cartão | profile-ui.js:47,53,56,79 |
| profileListed | input | 680 | type=checkbox | profile-ui.js:74,86 |
| profileAccountId | code | 682 |  | profile-ui.js:62 ; moderation-ui.js:162 |
| profileCopyId | button | 682 | Copiar · type=button | moderation-ui.js:162 |
| profileAdminNote | p | 683 | [hidden] | profile-ui.js:64 |
| profileStatus | p | 684 |  | profile-ui.js:58,75,84,87,89 |
| profileSave | button | 685 | Salvar perfil · type=button | profile-ui.js:56,82,87 |
| settingsDialog | dialog | 689 |  | catalog-tools.js:1 ; cloud-ui.js:192 ; nav.js:97 ; shell.js:303 ; loja-extra.js:204,306 ; owner-capas.js:243 |
| sourceHeading | h3 | 693 | Fontes do catálogo | shell.js:306 |
| sourceCount | span | 693 |  | catalog-sources.js:152 |
| sourceList | div | 694 |  | catalog-sources.js:151 |
| sourceStatus | p | 695 |  | catalog-sources.js:179,200,264 |
| addSource | button | 696 | Adicionar link · type=button | catalog-sources.js:194 |
| syncDefaultSources | button | 697 | Sincronizar fontes padrão · type=button | catalog-sources.js:200,257 |
| exportPs4Catalog | button | 698 | Exportar lista PKG do PS4 · type=button | catalog-sources.js:261 |
| autoExtract | input | 701 | type=checkbox | catalog-tools.js:75,121 ; shell.js:305 |
| downloadFolderHeading | h3 | 703 | Downloads no computador | shell.js:305 |
| chooseDownloadFolder | button | 706 | Escolher pasta · type=button | catalog-tools.js:82 |
| clearDownloadFolder | button | 707 | Usar Downloads do Windows · type=button | catalog-tools.js:90 |
| downloadFolderPath | p | 709 |  | catalog-tools.js:78 |
| gamesKey | input | 711 | type=password | catalog-tools.js:76,122,317,381,416 ; shell.js:309 ; owner-capas.js:244 |
| archiveAuthHeading | h3 | 713 | Internet Archive | shell.js:306 |
| archiveAuthStatus | p | 715 | Sessão não verificada. | catalog-tools.js:97,107,111 |
| archiveLogin | button | 716 | Entrar no Archive · type=button | catalog-tools.js:115 |
| archiveLogout | button | 716 | Sair · type=button | catalog-tools.js:116 |
| accountSettings | section | 718 |  | shell.js:305,375 |
| lumeAccountHeading | h3 | 719 | Conta Lume | **nenhuma referência em JS** |
| accountSignedOut | div | 720 |  | cloud-ui.js:159 |
| accountOpenInvite | button | 722 | Entrar ou criar conta · type=button | cloud-ui.js:192 ; profile-ui.js:51 |
| accountSignedIn | div | 724 | [hidden] | cloud-ui.js:160 |
| accountEmail | strong | 725 |  | cloud-ui.js:161 |
| accountLogout | button | 726 | Sair da conta · type=button | cloud-ui.js:193 ; shell.js:372 |
| accountRefreshDevices | button | 726 | Atualizar aparelhos · type=button | cloud-ui.js:198 |
| accountDevices | ul | 729 |  | cloud-ui.js:164,195 |
| accountStatus | p | 731 |  | cloud-ui.js:156 |
| coversIntro | p | 733 | As capas vêm da PlayStation Store , pelo código do jogo (CUS | catalog-tools.js:416 |
| coverStats | p | 734 |  | catalog-tools.js:370,416 ; shell.js:309 ; loja-extra.js:276 ; owner-capas.js:244 |
| coverTrack | div | 735 | [hidden] | catalog-tools.js:377 ; shell.js:309 ; owner-capas.js:244 |
| coverBar | div | 735 |  | catalog-tools.js:377 |
| bulkMetadata | button | 737 | Sincronizar todas as capas · type=button | catalog-tools.js:316,377,416,426 ; shell.js:309 ; loja-extra.js:276 ; owner-capas.js:244 |
| stopCovers | button | 738 | Parar · type=button · [hidden] | catalog-tools.js:377,427 ; owner-capas.js:244 |
| exportCatalog | button | 739 | Exportar catálogo · type=button | app.js:194 |
| settingsStatus | p | 741 |  | catalog-tools.js:316,377 ; shell.js:309 ; owner-capas.js:244 |
| metadataDialog | dialog | 745 |  | catalog-tools.js:2 |
| metadataSearch | form | 748 |  | catalog-tools.js:278 |
| gameQuery | input | 750 |  | catalog-tools.js:235,280 |
| metadataStatus | p | 753 |  | catalog-tools.js:275 |
| metadataResults | div | 754 |  | catalog-tools.js:236,275 |
| closeMetadata | button | 755 | Fechar · type=button | catalog-tools.js:311 |

## Anexo B. Ids criados pelo JS

| id | criado em | outros usos |
|---|---|---|
| emuReady | retro-ui.js:101 | retro-ui.js:237,239,290 |
| emuControls | retro-ui.js:101 | retro-ui.js:253,255 |
| favoriteCount | retro-ui.js:174 | favorites.js:34 |
| ps3Status | retro-ui.js:242 | retro-ui.js:263 |
| osk | gamepad.js:72 | gamepad.js:28,138 |
| lojaConsoles | shell.js:74 | shell.js:102 |
| lojaCategorias | shell.js:76 | shell.js:155 |
| letterRail | shell.js:170 | gamepad.js:27 |
| letterFlash | shell.js:172 | **nenhuma referência em JS** |
| lojaCoverBox | loja-extra.js:278 | loja-extra.js:275 |
| lojaCoverStatus | loja-extra.js:279 | loja-extra.js:250 |
| lojaCoverRun | loja-extra.js:279 | loja-extra.js:257,281 |
| lojaCoverReport | loja-extra.js:279 | loja-extra.js:287 |
| lojaOwnerOpen | loja-extra.js:279 | loja-extra.js:252,282 |
| lojaInfoStatus | loja-extra.js:279 | loja-extra.js:258 |
| lojaInfoRun | loja-extra.js:279 | loja-extra.js:270,283 |
| lojaInfoFolder | loja-extra.js:279 | loja-extra.js:284 |
| catalogValidationStatus | loja-extra.js:279 | loja-extra.js:272 |
| catalogValidationRun | loja-extra.js:279 | loja-extra.js:271,285 |
| catalogValidationOpen | loja-extra.js:279 | loja-extra.js:286 |
| ownerPickDialog | owner-capas.js:127 | **nenhuma referência em JS** |
| ocPickTitulo | owner-capas.js:128 | owner-capas.js:157 |
| ocQuery | owner-capas.js:129 | owner-capas.js:117,137,158 |
| ocBuscar | owner-capas.js:129 | owner-capas.js:136 |
| ocTipos | owner-capas.js:130 | owner-capas.js:138,159 |
| ocGrade | owner-capas.js:131 | owner-capas.js:116,139,140 |
| ocPc | owner-capas.js:132 | owner-capas.js:145 |
| ocLink | owner-capas.js:132 | owner-capas.js:151,158 |
| ocUsarLink | owner-capas.js:132 | owner-capas.js:150 |
| ocGerar | owner-capas.js:133 | owner-capas.js:154 |
| ocRemover | owner-capas.js:133 | owner-capas.js:155 |
| ocPickMsg | owner-capas.js:133 | owner-capas.js:141,143,148,152,158 |
| ownerCapasDialog | owner-capas.js:165 | **nenhuma referência em JS** |
| ocResumo | owner-capas.js:167 | owner-capas.js:73,202 |
| ocOrigens | owner-capas.js:168 | owner-capas.js:180 |
| ocEstado | owner-capas.js:169 | owner-capas.js:181 |
| ocBusca | owner-capas.js:170 | owner-capas.js:182 |
| ocAutoAll | owner-capas.js:171 | owner-capas.js:76,184 |
| ocStop | owner-capas.js:171 | owner-capas.js:76,184 |
| ocExpDesktop | owner-capas.js:172 | owner-capas.js:185 |
| ocExpPs4 | owner-capas.js:172 | owner-capas.js:185 |
| ocPasta | owner-capas.js:173 | owner-capas.js:186 |
| ocMsg | owner-capas.js:174 | owner-capas.js:107,109 |
| ocLista | owner-capas.js:175 | owner-capas.js:77,187 |
| ocPrev | owner-capas.js:176 | owner-capas.js:75,183 |
| ocPagina | owner-capas.js:176 | owner-capas.js:74 |
| ocNext | owner-capas.js:176 | owner-capas.js:75,183 |
| admEdMsg | admin-ui.js:329 | admin-ui.js:334 |
| admCapaTitulo | admin-ui.js:375 | admin-ui.js:396 |
| admCapaAtual | admin-ui.js:376 | admin-ui.js:370,386,398 |
| admCapaBusca | admin-ui.js:376 | admin-ui.js:355,383,397 |
| admCapaProcurar | admin-ui.js:376 | admin-ui.js:382 |
| admCapaGrade | admin-ui.js:377 | admin-ui.js:351,384 |
| admCapaPc | admin-ui.js:378 | admin-ui.js:387 |
| admCapaLink | admin-ui.js:378 | admin-ui.js:385,397 |
| admCapaUsarLink | admin-ui.js:378 | admin-ui.js:385 |
| admCapaTirar | admin-ui.js:378 | admin-ui.js:386 |
| admCapaMsg | admin-ui.js:379 | admin-ui.js:356,367,370,385,386,390… |
| admJuntarInfo | admin-ui.js:453 | admin-ui.js:465 |
| admJuntarNome | admin-ui.js:454 | admin-ui.js:466,477 |
| admJuntarNomes | admin-ui.js:454 | admin-ui.js:467 |
| admJuntarCapas | admin-ui.js:455 | admin-ui.js:461,469 |
| admJuntarLink | admin-ui.js:456 | admin-ui.js:468,473 |
| adminHeading | admin-ui.js:493 | **nenhuma referência em JS** |
| admResumo | admin-ui.js:493 | admin-ui.js:126 |
| admDestino | admin-ui.js:495 | admin-ui.js:181 |
| admModo | admin-ui.js:496 | admin-ui.js:184 |
| admEscopo | admin-ui.js:499 | admin-ui.js:261 |
| admSoIncompletos | admin-ui.js:500 | admin-ui.js:264 |
| admMsg | admin-ui.js:507 | admin-ui.js:161 |
| admBusca | admin-ui.js:509 | admin-ui.js:546,548 |
| admConsole | admin-ui.js:510 | admin-ui.js:136,544 |
| admTipo | admin-ui.js:511 | admin-ui.js:139,545 |
| admLojas | admin-ui.js:513 | admin-ui.js:132,542 |
| admSituacoes | admin-ui.js:514 | admin-ui.js:134,543 |
| admGrupoBar | admin-ui.js:515 | admin-ui.js:123 |
| admGrupoNome | admin-ui.js:515 | admin-ui.js:125 |
| admSelBar | admin-ui.js:516 | admin-ui.js:154 |
| admSelN | admin-ui.js:516 | admin-ui.js:156 |
| admTipoSel | admin-ui.js:518 | admin-ui.js:563 |
| admCab | admin-ui.js:520 | admin-ui.js:124,552 |
| admTodos | admin-ui.js:520 | admin-ui.js:149,478,556 |
| admLista | admin-ui.js:521 | admin-ui.js:143,565,587 |
| admPagina | admin-ui.js:522 | admin-ui.js:146 |
| adminCatalogoAbrir | admin-ui.js:595 | admin-ui.js:594 |

## Anexo C. Atributos data-* (contrato entre HTML e JS)

| atributo | index.html (linhas) | JS |
|---|---|---|
| data-a |  | owner-capas.js:83,84,188,189 ; admin-ui.js:95,103,104,144,573,574… |
| data-act |  | gamepad.js:75,106 |
| data-avatar |  | profile-ui.js:46,52,78 |
| data-banned |  | moderation-ui.js:107,151 |
| data-bios-folder |  | retro-ui.js:248,288 |
| data-bt |  | bartop-page.js:21,24 |
| data-btn-act |  | settings-extra.js:51,52,64,66,67 |
| data-btn-func |  | settings-extra.js:47,59,61 |
| data-btn-scope |  | settings-extra.js:43,59 |
| data-c |  | admin-ui.js:469,470,476 |
| data-cancel |  | ftp-page.js:269,277 |
| data-close |  | retro-ui.js:201,204,388,391 ; gamepad.js:129 |
| data-close-details |  | app.js:124,181,183 ; gamepad.js:129 |
| data-close-help | 535 | app.js:126 |
| data-close-mod | 655 | moderation-ui.js:138 |
| data-close-profile | 667,685 | profile-ui.js:81 |
| data-close-report | 641,648 | moderation-ui.js:79 |
| data-cloud-close | 476 | cloud-ui.js:153 |
| data-color |  | profile-ui.js:47,53,79 |
| data-console |  | retro-ui.js:77,135,280 |
| data-console-filter |  | retro-ui.js:72,281 |
| data-content-favorites |  | retro-ui.js:174,375 |
| data-content-filter |  | retro-ui.js:173,375 |
| data-cover-for |  | retro-ui.js:53,57 |
| data-credit-page |  | retro-ui.js:315,320 |
| data-credits-close | 518 | retro-ui.js:321 |
| data-ctl |  | retro-ui.js:256,286,287 |
| data-del |  | profile-ui.js:125,258 |
| data-do | 239,240,241,242,243,252,253,254 | ftp-page.js:252 |
| data-download-tab | 409,410,411 | downloads.js:185,186,435,436 |
| data-emoji |  | profile-ui.js:220,226,227,228 |
| data-emoji-for | 299,304 | profile-ui.js:231,255 |
| data-emu-clear |  | retro-ui.js:99,303 |
| data-emu-open |  | retro-ui.js:97,298 |
| data-emu-pick |  | retro-ui.js:98,304 |
| data-emu-site |  | retro-ui.js:100,285 |
| data-emuset | 385 | settings-extra.js:78,79,94,96,97,98… |
| data-emuset-ctl |  | settings-extra.js:31,92,93 |
| data-emuset-intro |  | settings-extra.js:19,85,88 |
| data-emuset-scale |  | settings-extra.js:17,85,87 |
| data-favorite-key |  | favorites.js:37,49 |
| data-file |  | app.js:180,186 |
| data-filter |  | app.js:126 |
| data-folder |  | retro-ui.js:201,203,205,388,393 |
| data-gate-tab | 24,25 | shell.js:338,345 |
| data-guide |  | retro-ui.js:248,289 |
| data-hb-id |  | retro-ui.js:184,186,397 ; favorites.js:71 |
| data-help-add | 543 | app.js:126 |
| data-hidden |  | moderation-ui.js:106,149 |
| data-i |  | ftp-page.js:98,114,139,150,151,156… ; rp-page.js:37,38,39,50 ; owner-capas.js:118,140 ; admin-ui.js:352,384 |
| data-id |  | app.js:80,88 ; downloads.js:320 ; queue-selection.js:8,16,18,23,28 ; catalog-tools.js:54 ; catalog-sources.js:386 ; favorites.js:61 ; settings-extra.js:78,79,98,99 ; profile-ui.js:121 ; shell.js:202 ; loja-extra.js:146 ; admin-ui.js:91,567,575 |
| data-invite-close | 608 | cloud-ui.js:91 |
| data-invite-tab | 618,619 | cloud-ui.js:52,53,88 |
| data-k |  | owner-capas.js:79,188 ; admin-ui.js:326,327,328,333,337 |
| data-key |  | gamepad.js:74,75,83,96,107 |
| data-l |  | admin-ui.js:132,513,542 |
| data-letter |  | shell.js:171,194,211,243 |
| data-local-place |  | ftp-page.js:284,287 |
| data-loja-console |  | shell.js:97,100,101,102 |
| data-loja-section |  | shell.js:135,154,155 |
| data-loja-store |  | shell.js:130,149,150,151 |
| data-mod-ban |  | moderation-ui.js:107,150,153 |
| data-mod-del |  | moderation-ui.js:120,147 |
| data-mod-mute |  | moderation-ui.js:105,157,160 |
| data-mod-resolve |  | moderation-ui.js:121,148 |
| data-mod-tab | 657 | moderation-ui.js:133,139 |
| data-mod-unlist |  | moderation-ui.js:106,149 |
| data-msg |  | profile-ui.js:120,257 |
| data-o |  | owner-capas.js:168,180 |
| data-open-import |  | app.js:126 |
| data-open-profile |  | profile-ui.js:165,261 |
| data-ord |  | admin-ui.js:124,520,552 |
| data-original |  | app.js:181,184 |
| data-p |  | owner-capas.js:130,138,159 |
| data-path |  | ftp-ui.js:89,94,104,134 |
| data-path-form | 236,249 | ftp-page.js:196,197 |
| data-play |  | retro-ui.js:388,390,392 |
| data-primary-download |  | app.js:181,185 |
| data-primary-send |  | app.js:181,185 |
| data-ps3-file |  | retro-ui.js:242,291,292,293 |
| data-ps3-fw |  | retro-ui.js:242,291,293 |
| data-queue-action |  | downloads.js:95,97,101,154 |
| data-react |  | profile-ui.js:120,257 |
| data-react-open |  | profile-ui.js:125,231,256 |
| data-recheck |  | retro-ui.js:248,290 |
| data-refresh | 236,249 | ftp-page.js:195 |
| data-remote-place |  | ftp-page.js:285,288 |
| data-remove |  | app.js:124,181,188 |
| data-report |  | moderation-ui.js:115 |
| data-report-dm |  | profile-ui.js:178 ; moderation-ui.js:61 |
| data-report-room |  | profile-ui.js:125 ; moderation-ui.js:60 |
| data-retro-id |  | retro-ui.js:48,57,58,397 ; favorites.js:65,68 |
| data-retro-open | 171 | retro-ui.js:276 |
| data-retry |  | ftp-page.js:88,99,149 |
| data-room |  | profile-ui.js:112,259 |
| data-rp |  | rp-page.js:37,38,39,46,49,52… |
| data-s |  | admin-ui.js:134,514,543 |
| data-scan-close | 499 | retro-ui.js:363 |
| data-send |  | app.js:180,187 ; retro-ui.js:201,203,208 |
| data-side | 234,247 | **nenhuma referência em JS** |
| data-sort |  | ftp-page.js:94,148 |
| data-source-remove |  | retro-ui.js:333,365,367 |
| data-source-rescan |  | retro-ui.js:331,365,366 |
| data-source-unknown |  | retro-ui.js:332,365,369 |
| data-status |  | moderation-ui.js:121,148 |
| data-store |  | retro-ui.js:201,209 |
| data-torrent-action |  | downloads.js:53,54,55,60 |
| data-up | 236,249 | ftp-page.js:194 |
| data-up-row |  | ftp-page.js:97,157 |
| data-user |  | profile-ui.js:122,123,136,172,260 |
| data-user-actions |  | moderation-ui.js:104 |
| data-view | 48,49,50,51,52,53,54,55 | nav.js:38,39,47,78 |
| data-x |  | owner-capas.js:128,135,166,179 ; admin-ui.js:323,331,375,381,452,460 |

## Anexo D. Seletores CSS declarados mais de uma vez (fora de @media, mesma grafia)

| seletor | onde |
|---|---|
| `.topbar` | styles.css:1, styles.css:10, shell.css:4, shell.css:101 |
| `.primary-button` | styles.css:1, styles.css:12, styles.css:388 |
| `.card-type` | styles.css:1, styles.css:9, styles.css:373, styles.css:374 |
| `.favorite-toggle` | styles.css:22, styles.css:373, styles.css:375, styles.css:380 |
| `.queue-select` | styles.css:33, styles.css:373, styles.css:375, styles.css:386 |
| `.top-actions` | styles.css:1, styles.css:401, shell.css:10 |
| `.add-button` | styles.css:1, styles.css:12 |
| `.ghost-button` | styles.css:1, styles.css:388 |
| `.media-card` | styles.css:1, styles.css:376, shell.css:46 |
| `.filter-chip` | styles.css:159, styles.css:393, shell.css:46 |
| `.ftp-table` | styles.css:246, styles.css:306, styles.css:441 |
| `.community-side` | styles.css:558, styles.css:667, styles.css:682 |
| `.community-here` | styles.css:558, styles.css:667, styles.css:682 |
| `.community-side h3` | styles.css:559, styles.css:683, styles.css:687 |
| `.community-side h3 .link-button` | styles.css:560, styles.css:684, styles.css:688 |
| `body.big-picture .topbar .nav-link` | shell.css:125, shell.css:128, shell.css:145 |
| `:root` | styles.css:1, styles.css:7 |
| `html` | styles.css:1, styles.css:378 |
| `body` | styles.css:1, styles.css:398 |
| `button` | styles.css:1, shell.css:46 |
| `input` | styles.css:1, shell.css:46 |
| `.brand` | styles.css:1, styles.css:9 |
| `.hero` | styles.css:1, shell.css:23 |
| `.eyebrow` | styles.css:1, styles.css:9 |
| `.kicker` | styles.css:1, styles.css:9 |
| `.dialog-kicker` | styles.css:1, styles.css:9 |
| `.hero h1 span` | styles.css:1, styles.css:13 |
| `.orbit` | styles.css:1, styles.css:14 |
| `.disc` | styles.css:1, styles.css:14 |
| `.library-section` | styles.css:1, styles.css:440 |
| `.library-tools` | styles.css:1, density.css:1 |
| `.media-grid` | styles.css:1, density.css:5 |
| `.media-card:hover` | styles.css:1, styles.css:377 |
| `.media-card:focus` | styles.css:1, styles.css:377 |
| `.details-copy h2` | styles.css:1, styles.css:693 |
| `.danger-button` | styles.css:1, styles.css:388 |
| `.toast` | styles.css:1, styles.css:43 |
| `.ps4-button` | styles.css:15, styles.css:388 |
| `.pc-button` | styles.css:15, styles.css:388 |
| `.favorite-toggle:hover` | styles.css:23, styles.css:383 |
| `.settings-check` | styles.css:37, styles.css:38 |
| `.download-history li` | styles.css:60, styles.css:67 |
| `.transfer-card h3` | styles.css:61, styles.css:63 |
| `.transfer-metrics` | styles.css:62, styles.css:64 |
| `.explorer-layout>aside` | styles.css:91, styles.css:92 |
| `.explorer-layout>section` | styles.css:91, styles.css:93 |
| `.entry-size` | styles.css:111, styles.css:112 |
| `.console-card` | styles.css:168, shell.css:46 |
| `.scan-shell` | styles.css:198, styles.css:221 |
| `.scan-sources li span` | styles.css:216, styles.css:221 |
| `.ftp-row.head` | styles.css:249, styles.css:307 |
| `.account-chip em` | styles.css:402, shell.css:13 |
| `.settings-page .source-settings>h3` | styles.css:408, styles.css:435 |
| `.emu-set-actions` | styles.css:429, styles.css:462 |
| `.profile-grid .compact-field span small` | styles.css:491, styles.css:611 |
| `.profile-privacy` | styles.css:498, styles.css:613 |
| `.conv-list` | styles.css:508, styles.css:685 |
| `.chat-messages` | styles.css:533, styles.css:670 |
| `.chat-form` | styles.css:539, styles.css:671 |
| `.community-layout.irc` | styles.css:557, styles.css:666 |
| `.room-list` | styles.css:561, styles.css:685 |
| `.here-list` | styles.css:561, styles.css:685 |
| `.room-create input` | styles.css:570, styles.css:689 |
| `.community-main` | styles.css:592, styles.css:668 |
| `.community-side .conv-item` | styles.css:606, styles.css:690 |
| `.community-main .chat-panel` | styles.css:608, styles.css:669 |
| `.mod-card footer` | styles.css:650, styles.css:655 |
| `body.big-picture[data-view="comunidade"] #communityPage` | styles.css:680, styles.css:686 |
| `.oc-bar select` | styles.css:716, styles.css:717 |
| `.oc-name small` | styles.css:723, styles.css:735 |
| `.admin-page .adm-lista` | styles.css:770, styles.css:813 |
| `.adm-filtros select` | styles.css:789, styles.css:797 |
| `.adm-chips .filter-chips` | styles.css:800, styles.css:822 |
| `.adm-selbar select` | styles.css:805, styles.css:806 |
| `.topbar .nav` | shell.css:5, shell.css:165 |
| `.topbar .nav-link` | shell.css:6, shell.css:165 |
| `.account-chip` | shell.css:11, shell.css:103 |
| `.settings-page .settings-columns` | shell.css:60, shell.css:112 |
| `.settings-col` | shell.css:61, shell.css:109 |
| `.card-opcoes b` | shell.css:150, shell.css:151 |
| `.card-opcoes i` | shell.css:150, shell.css:152 |

## Anexo E. Canais IPC de preload.js e quem usa

| window.desktop | canal | preload.js | usado em |
|---|---|---|---|
| platform | (sem canal) | 3 | loja-extra.js:72,168,186 |
| testFtp | ftp-test | 4 | app.js:192 ; ftp-page.js:35 |
| ftpmLocalList | ftpm-local-list | 5 | ftp-page.js:7,68 |
| ftpmLocalPlaces | ftpm-local-places | 6 | ftp-page.js:283,294 |
| ftpmLocalEdit | ftpm-local-edit | 7 | ftp-page.js:231,235,239,242 |
| ftpmRemoteList | ftpm-remote-list | 8 | ftp-page.js:68 |
| ftpmRemoteEdit | ftpm-remote-edit | 9 | ftp-page.js:231,235,247 |
| ftpmEnqueue | ftpm-enqueue | 10 | retro-ui.js:193 ; ftp-page.js:207 |
| ftpmCancel | ftpm-cancel | 11 | ftp-page.js:277,278 |
| ftpmClear | ftpm-clear | 12 | ftp-page.js:279 |
| cloudCommunity | cloud-community | 15 | profile-ui.js:6,11 ; moderation-ui.js:4,9 |
| cloudCatalog | cloud-catalog | 16 | catalogo-oficial.js:37 ; admin-ui.js:8,166,279,295,304 |
| adminPlanilhaSalvar | admin-planilha-salvar | 17 | admin-ui.js:198 |
| adminPlanilhaAbrir | admin-planilha-abrir | 18 | admin-ui.js:179 |
| adminVarrer | admin-varrer | 19 | admin-ui.js:246 |
| adminVarrerParar | admin-varrer-parar | 20 | admin-ui.js:255,535 |
| adminCapaArquivo | admin-capa-arquivo | 21 | admin-ui.js:389 |
| adminCapaTestar | admin-capa-testar | 22 | admin-ui.js:360,417 |
| readTestCatalog | read-test-catalog | 23 | catalog-sources.js:485 |
| pathForFile | (sem canal) | 24 | ftp-page.js:189 |
| onFtpmQueue | ftpm-queue | 25 | ftp-page.js:272 |
| ftpList | ftp-explore-list | 26 | ftp-ui.js:72,251 |
| ftpEdit | ftp-explore-edit | 27 | ftp-ui.js:339,344,355,365 |
| ftpUploadLocal | ftp-explore-upload | 28 | ftp-ui.js:373 |
| ftpDownloadLocal | ftp-explore-download | 29 | ftp-ui.js:386 |
| download | torrent-add, download-file | 30 | downloads.js:130 |
| downloadExtract | download-extract | 33 | catalog-tools.js:148 |
| pickDownloadFolder | pick-download-folder | 34 | catalog-tools.js:83 |
| libraryInfo | library-info | 35 | app.js:146 |
| queueActivity | queue-activity | 36 | nenhum uso direto encontrado |
| checkLocalCopies | check-local-copies | 37 | downloads.js:206,219 ; retro-ui.js:146 |
| showLocalCopy | show-local-copy | 38 | retro-ui.js:205 |
| readGithubCatalog | read-github-catalog | 39 | catalog-sources.js:61,492 |
| readPackagedCatalog | read-packaged-catalog | 40 | catalog-sources.js:59 |
| readLumeV2Catalog | read-lume-v2-catalog | 41 | catalog-sources.js:95 |
| torrentAdd | torrent-add | 42 | app.js:150,206 |
| torrentList | torrent-list | 43 | downloads.js:58 |
| torrentOpenExtracted | torrent-open-extracted | 44 | downloads.js:60 |
| torrentPause | torrent-pause | 45 | downloads.js:60 |
| torrentResume | torrent-resume | 46 | downloads.js:60 |
| torrentRemove | torrent-remove | 47 | downloads.js:60 |
| onTorrentProgress | torrent-progress | 48 | downloads.js:62 |
| exportPs4Catalog | export-ps4-catalog | 49 | catalog-sources.js:267 |
| sendExtracted | send-extracted-to-ps4 | 50 | catalog-tools.js:175 |
| lookupGame | game-metadata | 51 | catalog-tools.js:260 |
| sendToPs4 | send-to-ps4 | 52 | app.js:170 |
| exportCatalog | export-catalog | 53 | app.js:194 |
| openExternal | open-external | 54 | app.js:184 ; catalog-tools.js:245 ; catalog-sources.js:164 ; retro-ui.js:289,320 ; loja-extra.js:238 |
| archiveLogin | archive-login | 55 | catalog-tools.js:99 |
| archiveLogout | archive-logout | 56 | catalog-tools.js:116 |
| archiveAuthStatus | archive-auth-status | 57 | catalog-tools.js:97,102 |
| archiveSyncSession | archive-sync-session | 58 | catalog-tools.js:106 ; cloud-ui.js:114,118 |
| cancelDownload | cancel-download | 59 | downloads.js:149,388 |
| discardPartial | discard-partial | 60 | downloads.js:151 |
| pauseDownload | pause-download | 61 | downloads.js:146,389 |
| updateDownload | app-update-download | 62 | nenhum uso direto encontrado |
| updateInstall | app-update-install | 63 | shell.js:400 |
| updateCheck | app-update-check | 64 | shell.js:404 |
| updateState | app-update-state | 65 | shell.js:406 |
| bigPicture | big-picture | 66 | shell.js:419 |
| chiakiLaunch | chiaki-launch | 67 | nenhum uso direto encontrado |
| btProcurar | bt-procurar | 69 | bartop-page.js:3,13 |
| btAutorizar | bt-autorizar | 70 | bartop-page.js:32 |
| btConectar | bt-conectar | 71 | bartop-page.js:41 |
| btFechar | bt-fechar | 72 | bartop-page.js:29 |
| btControle | bt-controle | 73 | bartop-page.js:97,114 |
| onBtCodigo | bt-codigo | 74 | bartop-page.js:36 |
| onBtVideo | bt-video | 75 | bartop-page.js:52 |
| onBtSom | bt-som | 76 | bartop-page.js:81 |
| onBtFim | bt-fim | 77 | bartop-page.js:48 |
| rpConsoles | rp-consoles | 78 | rp-page.js:5,26 |
| rpWake | rp-wake | 79 | rp-page.js:52 |
| rpStart | rp-start | 80 | rp-page.js:71 |
| rpStop | rp-stop | 81 | rp-page.js:94 |
| rpSession | rp-session | 82 | rp-page.js:112 |
| rpRect | rp-rect | 83 | rp-page.js:64 |
| rpVisible | rp-visible | 84 | rp-page.js:106 |
| rpFocus | rp-focus | 85 | rp-page.js:96 |
| rpFullscreen | rp-fullscreen | 86 | rp-page.js:87 ; bartop-page.js:118 |
| rpLicense | rp-license | 87 | rp-page.js:97 |
| onRpState | rp-state | 88 | rp-page.js:89 |
| onBigPicture | big-picture | 89 | shell.js:432 |
| onAppUpdate | app-update | 90 | shell.js:405 |
| retroLibrary | retro-library | 91 | retro-ui.js:6,219 ; settings-extra.js:26 ; owner-capas.js:30 |
| retroCover | retro-cover | 92 | retro-ui.js:50 |
| retroPlay | retro-play | 93 | retro-ui.js:379 |
| retroOpenFolder | retro-open-folder | 94 | retro-ui.js:274 ; settings-extra.js:96 |
| retroPickRoot | retro-pick-root | 95 | retro-ui.js:279 ; settings-extra.js:97 |
| retroCredits | retro-credits | 96 | retro-ui.js:314 |
| retroScanPick | retro-scan-pick | 97 | retro-ui.js:359,361 |
| retroScanRun | retro-scan-run | 98 | retro-ui.js:348 |
| retroScanCancel | retro-scan-cancel | 99 | retro-ui.js:362 |
| onRetroScanProgress | retro-scan-progress | 100 | retro-ui.js:355 |
| retroSourceRemove | retro-source-remove | 101 | retro-ui.js:367 |
| retroSourceUnknown | retro-source-unknown | 102 | retro-ui.js:369 |
| retroShowGame | retro-show-game | 103 | retro-ui.js:393 |
| retroPickEmulator | retro-pick-emulator | 104 | retro-ui.js:305 |
| retroClearEmulator | retro-clear-emulator | 105 | retro-ui.js:303 |
| retroOpenEmulator | retro-open-emulator | 106 | retro-ui.js:299 ; settings-extra.js:99 |
| retroReady | retro-ready | 107 | retro-ui.js:238 |
| retroControls | retro-controls | 108 | retro-ui.js:254 ; settings-extra.js:8,30 |
| retroControlsSet | retro-controls-set | 109 | retro-ui.js:287 ; settings-extra.js:93 |
| retroVideoGet | retro-video-get | 110 | settings-extra.js:71 |
| retroVideoSet | retro-video-set | 111 | settings-extra.js:87,88 |
| retroButtonsGet | retro-buttons-get | 112 | settings-extra.js:38,39 |
| retroButtonsSet | retro-buttons-set | 113 | settings-extra.js:55 |
| retroGamepad | retro-gamepad | 114 | retro-ui.js:264,266 |
| retroPs3Firmware | retro-ps3-firmware | 115 | retro-ui.js:294 |
| retroPs3FirmwareFile | retro-ps3-firmware-file | 116 | retro-ui.js:294 |
| onRetroPs3Status | retro-ps3-status | 117 | retro-ui.js:263 |
| retroOpenBiosFolder | retro-open-bios-folder | 118 | retro-ui.js:288 ; settings-extra.js:98 |
| retroEmulatorSite | retro-emulator-site | 119 | retro-ui.js:285 |
| cloudStatus | cloud-status | 120 | catalogo-oficial.js:33 ; cloud-ui.js:5,41 ; profile-ui.js:278,279 ; shell.js:367,370 |
| cloudLogin | cloud-login | 121 | cloud-ui.js:81,112 ; shell.js:355 |
| cloudRegister | cloud-register | 122 | cloud-ui.js:81,112 ; shell.js:355 |
| cloudLogout | cloud-logout | 123 | cloud-ui.js:135,194 |
| cloudApprove | cloud-approve | 124 | cloud-ui.js:143 |
| cloudSync | cloud-sync | 125 | cloud-ui.js:127 |
| cloudDevices | cloud-devices | 126 | cloud-ui.js:182 |
| cloudRevoke | cloud-revoke | 127 | cloud-ui.js:188 |
| accountInviteAuto | (sem canal) | 129 | cloud-ui.js:96 |
| onCloudStatus | cloud-status | 130 | cloud-ui.js:42 ; profile-ui.js:280 ; shell.js:371 |
| onProgress | transfer-progress | 131 | downloads.js:391 ; ftp-ui.js:441 |
| lojaCoversKnown | loja-covers-known | 133 | loja-extra.js:5,295 |
| lojaCoversFill | loja-covers-fill | 134 | loja-extra.js:177 |
| lojaCoversCancel | loja-covers-cancel | 135 | nenhum uso direto encontrado |
| lojaInfoRead | loja-info-read | 136 | loja-extra.js:84 |
| lojaInfoFill | loja-info-fill | 137 | loja-extra.js:194 |
| lojaInfoCancel | loja-info-cancel | 138 | loja-extra.js:283 |
| lojaInfoStats | loja-info-stats | 139 | loja-extra.js:84,200 |
| lojaInfoFolder | loja-info-folder | 140 | loja-extra.js:284 |
| onLojaInfoFound | loja-info-found | 141 | loja-extra.js:196 |
| onLojaInfoProgress | loja-info-progress | 142 | loja-extra.js:197 |
| lojaOpen | loja-open | 143 | loja-extra.js:287 |
| onLojaCoverFound | loja-covers-found | 144 | loja-extra.js:152 |
| onLojaCoversProgress | loja-covers-progress | 145 | loja-extra.js:156 |
| catalogValidationStart | catalog-validation-start | 146 | loja-extra.js:285 |
| catalogValidationPause | catalog-validation-pause | 147 | loja-extra.js:285 |
| catalogValidationState | catalog-validation-state | 148 | loja-extra.js:296 |
| catalogValidationOpen | catalog-validation-open | 149 | loja-extra.js:286 |
| onCatalogValidationProgress | catalog-validation-progress | 150 | loja-extra.js:155 |
| capasPacoteEstado | capas-pacote-estado | 152 | loja-extra.js:103 |
| capasLookup | capas-lookup | 153 | loja-extra.js:96,104,108 |
| ownerStatus | owner-status | 154 | owner-capas.js:5,209 |
| ownerState | owner-state | 155 | owner-capas.js:41,92 |
| ownerAuto | owner-auto | 156 | owner-capas.js:91,99,238 |
| ownerCapasCatalogo | owner-capas-catalogo | 157 | owner-capas.js:100,239 |
| ownerAutoCancel | owner-auto-cancel | 158 | owner-capas.js:184 |
| ownerCandidates | owner-candidates | 159 | owner-capas.js:117 ; admin-ui.js:363,364,418,419 |
| ownerPick | owner-pick | 160 | owner-capas.js:142,147,151 |
| ownerPickFile | owner-pick-file | 161 | owner-capas.js:146 |
| ownerGenerate | owner-generate | 162 | owner-capas.js:154 |
| ownerClear | owner-clear | 163 | owner-capas.js:155 |
| ownerExport | owner-export | 164 | owner-capas.js:106 |
| ownerOpenFolder | owner-open-folder | 165 | owner-capas.js:186 |
| onOwnerProgress | owner-progress | 166 | owner-capas.js:193 |
| onOwnerFound | owner-found | 167 | owner-capas.js:194 |
