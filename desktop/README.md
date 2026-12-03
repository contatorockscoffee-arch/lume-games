> **Como lançar uma versão:** só pelo workflow **Desktop - gerar e publicar** (veja o `README.md` da raiz). Não existe outro fluxo.

# Lume Homebrew (desktop) 2.9.0

> **2.9.0:** o **modo dono** agora liga pela **conta administradora** (a mesma da moderação; lembrada neste PC, funciona offline) em vez de arquivo; **quem não é dono não busca capa nem descrição** (nenhuma chamada à Wikipédia ou a outras bases) e usa só o pacote de capas e descrições. O perfil explica como virar administradora. Detalhes em `LEIA-ANTES.md`, seção "Versão 2.9.0".

# Lume Homebrew (desktop) 2.8.0

> **2.8.0 (01/12/2026):** **modo dono** (escondido, só com `owner.json`) para montar o banco de capas e **gerar o pacote de capas** do desktop e do PS4; quem recebe o app já vem com as capas, sem botão de buscar capa. Formato em `FORMATO-PACOTE-CAPAS.md`; detalhes em `LEIA-ANTES.md`, seção "Versão 2.8.0".

# Lume Homebrew (desktop) 2.7.1

> **2.7.1 (01/12/2026):** correção das descrições da Loja. A busca agora **espera e continua** quando a Wikipédia pede para esperar (antes parava), e jogos de PS4 usam a **PlayStation Store em português** como primeira fonte. A ficha mostra o tamanho mesmo sem arquivos listados.

# Lume Homebrew (desktop) 2.7.0

> **2.7.0 (01/12/2026, em cima da 2.6.3):** capas que faltam na Loja buscadas sozinhas e guardadas no PC, **ficha técnica** no painel do jogo e **descrição curta em português** da Wikipédia (sem chave de API). Detalhes em `LEIA-ANTES.md`, seção "Versão 2.7.0".

## Novo na 2.7.0
- **Capas da Loja**: jogos e ROMs sem capa ganham capa em segundo plano (PS4 pelo código CUSA na PlayStation Store; PS1/PS2/PSP e ROMs pela base libretro, com comparação de nomes tolerante). Ficam guardadas no PC. O que não achar vai para `DocumentosLumeRelatório de capas da Loja.html`, com os 3 nomes mais parecidos. Em Configurações › Capas: "Buscar capas da Loja agora" e "Abrir relatório de capas".
- **Ficha técnica** no painel do jogo: nome limpo, console, versão, região, disco, tamanho e código; o nome completo do arquivo fica pequeno embaixo.
- **Descrição curta** (1–2 frases) da **Wikipédia** em português, buscada em segundo plano; se só houver em inglês, fica para o Claude Code traduzir (`tools/descrever-jogos/LEIA.md`); sem fonte confiável, fica em branco. O painel mostra "Fonte: Wikipédia" com o link.

# Lume Homebrew (desktop) 2.6.0

> **2.6.0 (01/12/2026, publicada):** **moderação da Comunidade** e a Comunidade **cabendo na tela** de cada um. Precisa do servidor atualizado (branch `moderacao` do `lume-games`). Detalhes em `LEIA-ANTES.md`, seção "Versão 2.6.0".

## Novo na 2.6.0
- **Regras da Comunidade**: na primeira vez aparece uma tela curta com as regras; só depois de "Li e aceito" dá para falar. Botão **Regras** para ler de novo.
- **Denunciar**: ⚑ nas mensagens das salas, "Denunciar" nas mensagens privadas recebidas e no cabeçalho da conversa (perfil). Motivo + detalhes; só a moderação vê.
- **Painel de moderação** (só para a conta moderadora, definida no servidor pelo **ID da conta**, que aparece no perfil): denúncias com o texto denunciado, apagar mensagem, silenciar (10 min a 7 dias), banir, tirar perfil da lista, resolver; aba Pessoas com busca. Selo **MOD** nas mensagens da moderação.
- **Automático**: palavrões e ofensas viram asteriscos; apelido e nome de sala ofensivos são recusados; anti-flood; contas com menos de 7 dias não mandam links.
- **Comunidade cabe na tela**: a página não rola mais; só as listas e a conversa rolam por dentro; o campo de escrever e o Enviar ficam sempre embaixo; depois de enviar a conversa desce e o cursor volta ao campo. Conferido em 1280×720, 1366×768, 1920×1080, 2560×1440 e Big Picture.
- Testes: `test/test-moderacao-260.js`, `test/test-comunidade-tela-260.js` (servidor local, tudo inventado).

# Lume Homebrew (desktop) 2.5.0

> **2.5.0 (01/12/2026, publicada; inclui a 2.4.0):** cabeçalho com **avatar** (sem e-mail e sem "+ Adicionar"), **perfil** salvo na conta Lume, aba **Comunidade** com **salas de bate-papo** (estilo mIRC) e conversa privada, e Loja com **3 botões** (Jogos, Homebrew e emuladores, ROMs) e filtros de console à mostra. Precisa do servidor `lume-api` atualizado (branch `comunidade-perfil` do repositório `lume-games`). Detalhes em `LEIA-ANTES.md`, seção "Versão 2.5.0".

## Novo na 2.5.0
- **Avatar no cabeçalho**: no lugar do e-mail, um avatar redondo. Clicar abre o **perfil**: galeria com 16 avatares desenhados no visual do Lume, apelido, idade (só você vê), console favorito, cidade, "sobre você", cor do cartão e "aparecer na Comunidade". Fica salvo **na conta Lume** (servidor).
- **Comunidade** (nova aba, entre Emuladores e Configurações):
  - **Salas oficiais**: Geral, **Ajuda** (para pedir ajuda), Jogos antigos, PS4, Emuladores, Homebrew. **Salas da galera**: qualquer pessoa cria (até 3), com nome e tema; quem criou pode apagar.
  - Na sala: mensagens de todos com avatar e apelido, **emoji** (botão 😀) e **reações** (👍 ❤️ 😂 😮 😢 🔥 🎮 👏). Só texto: sem imagens.
  - Do lado: **Na sala agora** e **Todo mundo**. Clicar em alguém abre a **conversa privada**. Aviso de mensagem nova no cabeçalho.
  - **Bloquear**: a pessoa não manda mais mensagem privada, um some da lista do outro e as mensagens dela somem das salas para você.
  - E-mail e idade nunca aparecem para os outros.
- **Sem "+ Adicionar"** e sem os botões de importar fonte/URL.
- **Loja**: só **Jogos** (abre aqui), **Homebrew e emuladores** e **ROMs**. Jogos e ROMs com a fileira **Console** sempre à mostra; Homebrew sem filtros. Por enquanto os chips de console são só a estrutura e o visual (ainda não filtram; a lista de consoles será escolhida depois).
- Teste: `node test/test-perfil-250.js` (servidor lume-api local + contas e catálogo **inventados**, 25 verificações).

> **2.4.0 (01/12/2026, ainda não publicada):** nos emuladores, "Tela cheia" virou **Tamanho da imagem** (a janela do jogo fica sempre em tela cheia) e entrou **Abertura do console** (com a BIOS da própria pessoa). Detalhes em `LEIA-ANTES.md`, seção "Versão 2.4.0".

## Novo na 2.4.0
- **Tamanho da imagem** (menu Vídeo do jogo, tecla Esc; e Configurações › Emuladores), salvo por console, igual ao PS4:
  - **Proporção original**: o jogo na proporção do console (4:3 etc.), centralizado, com faixas pretas dos lados.
  - **Pixels inteiros**: a maior ampliação exata (2×, 3×, 4×…) na altura, pixels todos do mesmo tamanho.
  - **Esticar na tela**: ocupa a tela inteira.
  - A janela do jogo fica **sempre em tela cheia** (antes a opção "Tela cheia" tirava a janela da tela cheia).
- **Emuladores de PC**, onde o emulador tem a opção: PCSX2 (PS2) com os 3 tamanhos; Dolphin (GameCube/Wii) e xemu (Xbox) com original e esticar. RPCS3, Cemu, Azahar e Flycast ficam como estavam.
- **Abertura do console** (ligada por padrão, só quando há a BIOS da própria pessoa; o Lume não traz BIOS):
  - PS1: logo da BIOS da Sony antes do jogo (opção no menu Vídeo do jogo; vale na próxima vez que o jogo abrir).
  - PS2: abertura do PS2 (PCSX2 sem "fast boot").
  - GameCube: abertura do GameCube quando o IPL.bin do seu console está na pasta do Dolphin (`GC\USA|EUR|JAP\IPL.bin`).
  - Xbox: animação de início do Xbox (xemu).
  - Saturn e Sega CD já mostram a abertura quando a BIOS está na pasta.
- Teste: `node test/test-video-240.js <pasta-com-roms-homebrew>` (usa 240pee.nes, livre; para o PS1 usa arquivos inventados).


> **2.3.0 (01/12/2026):** Configurações reorganizadas (sem "Fontes do catálogo" na tela, botão **Sincronizar todas as capas**, nova seção **Emuladores**), app bem mais fluido, layout revisado (estrela centralizada, botões iguais, rodapé no lugar) e responsivo de 1024 px a 2560 px. Detalhes em `LEIA-ANTES.md`, seção "Versão 2.3.0".

## Novo na 2.3.0

### Configurações
- **Fontes do catálogo** saiu da tela. As fontes continuam no app e sincronizam sozinhas ao abrir o Lume.
- **Capas e metadados:** mostra quantos jogos têm e quantos não têm capa. **Sincronizar todas as capas** confere a lista inteira e preenche só as que faltam (sem capa, capa provisória ou capa que não carrega), com barra de progresso e botão **Parar**.
  - Fonte principal: **PlayStation Store**, pelo código CUSA. A capa da Sony para aquele código é aceita mesmo quando o nome é um pouco diferente (por exemplo, com ™). Antes isso fazia muitas capas serem descartadas.
  - Sem CUSA: Wikipédia ou TheGamesDB (com chave), só quando o nome bate exatamente.
- **Emuladores** (novo): "Jogar com" (Automático/Controle/Teclado), pasta das ROMs (abrir/trocar), os 9 emuladores de PC com **Configurar** (abre a tela de configuração do próprio emulador) e **Pasta da BIOS** (PS2 e Xbox), e a lista dos 40 núcleos que rodam dentro do Lume.
- Continuam: Big Picture, Conta Lume com aparelhos conectados, Atualizações, Downloads no computador, Internet Archive, Controle e teclado.

### Fluidez (medido no app, catálogo com ~11 mil itens)
| | antes | 2.3.0 |
|---|---|---|
| Rolagem da Loja | ~40 quadros/s, picos de 188 ms | 60 quadros/s |
| Filtro "Jogos" | 961 ms | ~170 ms |
| Digitar na busca | 875 ms por letra | espera 90 ms e redesenha em ~170 ms |
| Abrir um card | 790 ms | ~65 ms |
- Biblioteca de Games/Emuladores pré-carregada em segundo plano após abrir (a 1ª visita à aba fica instantânea).
- Botões de download (Pausar, Continuar, Cancelar, também nos torrents) mudam na hora do clique.

### Layout
- Estrela de favorito desenhada (antes o caractere ☆ ficava torto na bolinha); selo do console não fica mais embaixo do quadradinho de seleção; botões com a mesma altura e efeito de clique; busca sem a barra por cima da lupa; rodapé sempre no fim da tela.
- **Responsivo:** em 2560 px o FTP ocupa a altura toda e as Configurações não esticam os botões; em 1366/1280 px o cabeçalho encurta ("FTP", "PS4") e nada é cortado; abaixo de 1250 px os botões FTP e Conectar PS4 não somem mais.

### Testes da 2.3.0
- `node test/test-config-230.js` — Configurações, capas (com consulta falsa, nada vai para a internet), estrela, selo, fluidez, rodapé, botão Cancelar.
- Os testes da 2.2.0 (FTP, FTP no PS4 real, Remote Play) continuam valendo.


> **2.2.0 (01/12/2026):** FTP do PS4 com cara de FileZilla de verdade (ordenar por coluna, duplo clique entra na pasta, teclado completo) e **"Conectar PS4" dentro do Lume** (a tela do PS4 aparece numa aba do próprio Lume, sem abrir outro programa por fora). Detalhes e testes em `LEIA-ANTES.md`, seção "Versão 2.2.0".
> As versões 2.0.x–2.1.1 (catálogo novo, torrent etc.) foram feitas fora deste texto e não estão descritas aqui.

## Novo na 2.2.0

### FTP do PS4 (aba "FTP do PS4"), nos dois painéis (Este PC e PS4)
- **Ordenar:** clique em **Nome**, **Tamanho** ou **Modificado**. A seta (▲/▼) mostra a direção; clicar de novo inverte. Pastas ficam **sempre** antes dos arquivos. A ordem escolhida fica salva.
- **Duplo clique** em pasta entra nela (antes não funcionava); em `..` sobe. Duplo clique em **arquivo** envia (PC → PS4) ou baixa (PS4 → PC).
- **Seleção:** clique, **Ctrl+clique** (soma/tira) e **Shift+clique** (intervalo).
- **Teclado** (com a lista em foco): ↑/↓, Shift+↑/↓, Home/End, PageUp/PageDown, letra (pula para o item), **Enter** (abre a pasta ou transfere), **Backspace** (pasta de cima), Delete, F2 (renomear), F5 (atualizar), Ctrl+A.
- **Caminho editável:** digite o caminho na barra e Enter (Esc desfaz). `C:` vira `C:\`; no PS4, `data` vira `/data`.
- **Arrastar** de um painel para o outro, e arquivos do **Explorer do Windows** direto para o painel do PS4.
- **Tamanhos legíveis** (`10 B`, `49 KB`, `8,0 MB`, `1,25 GB`) e rodapé com "N pasta(s) · N arquivo(s) · total" ou o que está selecionado.
- **Estados claros:** "Conectando ao PS4…", "Carregando…" sobre a lista, e caixa vermelha com o motivo e **Tentar de novo** quando uma pasta não abre ou a conexão falha. IP errado agora avisa em **10 s** (antes ficava ~20 s em "Conectando…").

### Conectar PS4 (Remote Play) dentro do Lume
- O botão **Conectar PS4** abre a aba **Remote Play** do Lume (não abre mais o chiaki-ng em outra janela).
- O Lume **procura o PS4 na rede** (pelo IP digitado e por broadcast), mostra nome, IP, firmware e se está **Ligado / Em repouso**.
- **Primeira vez:** "Registrar este PS4" abre a tela de registro dentro do Lume. No PS4: *Configurações › Configurações de conexão do Remote Play › Adicionar dispositivo* mostra um código de 8 dígitos; informe esse código (e a conta PSN) na tela de registro.
- Depois: **▶ Jogar** abre a imagem do PS4 dentro do Lume. Botões: **Tela cheia** (Esc sai), **Teclado no PS4**, **Encerrar**. Em repouso: **Acordar PS4**.
- Ao trocar de aba a imagem some (a sessão continua); ao voltar, reaparece.
- **Motor:** chiaki-ng 1.10.1 (software livre, **AGPL-3.0**), incluído sem alterações. Licença e código-fonte: `vendor/emuladores/chiaki-ng/LICENCA-chiaki-ng.txt` e `FONTE-chiaki-ng.txt`; o código-fonte também vai junto de cada release no GitHub (`chiaki-ng-1.10.1-src.tar.gz`).
- Na primeira vez o Windows pode perguntar se o "Open-Source PlayStation Remote Play App" pode usar a rede: clique **Permitir** (sem isso o PS4 não é encontrado pelo motor).

### Testes da 2.2.0
- `node test/test-ftp-aba.js` — servidor FTP de teste no lugar do PS4, cliques e teclas de verdade (27 verificações).
- `set LUME_PS4_IP=192.168.x.x && node test/test-ftp-ps4-real.js` — PS4 de verdade, **só leitura**.
- `set LUME_PS4_IP=192.168.x.x && node test/test-remote-play.js` — aba Remote Play, janela do motor dentro do Lume (não faz streaming).
- Com `LUME_APP_EXE=<caminho do .exe>` os três testam o app empacotado.

> **1.9.0:** mesma navegação do PS4 2.3.x (cabeçalho fixo com L1/R1, Loja em seções, barra A–Z com L2/R2, busca com teclado na tela, modo emulação), modo Big Picture (tela cheia de console), login obrigatório e atualização automática assinada (`UPDATE-CHANNEL.md`). Detalhes em `LEIA-ANTES.md`, seção "Versão 1.9.0".

> **Para quem for mexer em downloads:** o caminho completo do homebrew (lista → fila → servidor → arquivo → PS4) e dos emuladores de PC está desenhado em `LEIA-ANTES.md`, seção **"Caminho do download: como não falhar"**.

## Novo na 1.8.0: convite da conta Lume (igual ao PS4 1.8.0)

- **Ao abrir sem conta**, depois de uns 2,5 s, aparece o convite "CONTA LUME • GRÁTIS / Salve suas coisas na nuvem".
  - Tem as abas **Entrar** e **Criar conta**, com e-mail e senha digitados no próprio convite.
  - Tem **Agora não** e **Não perguntar de novo**.
- **"Sincronizar agora" sem conta** abre o mesmo convite.
- **Configurações › Conta Lume** mostra:
  - o e-mail conectado e o botão **Sair da conta**;
  - os **Aparelhos conectados** (`GET /devices`), com **Desconectar** em cada um (`POST /devices/revoke`). Assim dá para tirar um PS4 da conta pelo PC.
- A "Conta Lume" antiga das Configurações (`app/account.js`, que dizia sincronizar só preferências) saiu. Agora existe uma conta só, a da nuvem.
- Detalhes, testes (`test/test-conta.js`, 13 de 13) e o que não foi verificado estão no `LEIA-ANTES.md`, seção "Versão 1.8.0".

## Novo na 1.7.0: emuladores de PC prontos para jogar

- **Controles prontos** (`emu-setup.js`), com a escolha **Jogar com: Automático, Controle ou Teclado** na página de cada console de PC. O modo Automático usa o controle se o Lume tiver visto algum.

  | Emulador | O que o Lume configura |
  |---|---|
  | PCSX2 | teclado e controle juntos no jogador 1 |
  | Dolphin (GameCube/Wii) | GCPad e Wiimote com Nunchuk no controle XInput, ou o teclado padrão do Dolphin |
  | RPCS3 | jogador 1 no XInput, no controle de PS4/PS5 (reconhecido sozinho) ou no teclado |
  | Cemu | Wii U GamePad no XInput ou no teclado (o Cemu vem sem nada configurado) |
  | xemu | o controle entra sozinho; no modo teclado, o teclado fica na porta 1 |
  | Flycast | teclado e controle já funcionam sozinhos |

- **Tela cheia** em todos os emuladores, pelos argumentos de cada um.
- **PCSX2**: o arquivo de configuração agora tem `SettingsVersion`. Sem isso, o PCSX2 da 1.6.0 pediria para "resetar as configurações" na primeira vez. O assistente inicial é pulado e a BIOS já fica apontada para `roms\ps2\bios`.
- **PS3**: o botão "Instalar firmware do PS3" abre a página oficial da Sony numa janela do Lume, com o link de download destacado. A pessoa clica em baixar e o Lume salva o PS3UPDAT.PUP, confere se é firmware e instala com `rpcs3 --installfw`. Também dá para escolher um arquivo PS3UPDAT.PUP já baixado.
- **Xbox**: o **HD do Xbox já vem com o Lume** (a imagem sem direitos autorais do próprio projeto xemu). Quando a pessoa coloca o MCPX e a BIOS do console dela em `roms\xbox\bios`, o Lume reconhece os arquivos pelo tamanho e configura o xemu sozinho.
- **O que falta**: a página do PS2, do PS3 e do Xbox mostra o que está faltando, com um passo a passo, "Abrir pasta da BIOS", o guia oficial e "Já coloquei: conferir".
- Sem a BIOS ou o firmware, o "Jogar" mostra um aviso claro em vez de abrir o emulador com erro.
- A BIOS do PS2 e os arquivos do Xbox **não podem ser baixados**: são da Sony e da Microsoft e precisam vir do próprio console da pessoa.

## Novo na 1.6.0: emuladores de PC embutidos, Vídeo e Controles no jogo, aba FTP estilo FileZilla

- **Emuladores embutidos.** Vêm prontos no app, baixados dos lançamentos oficiais e sem alterações, em `vendor/emuladores` (no instalador, `resources\emuladores`):

  | Console | Emulador e versão | Licença |
  |---|---|---|
  | PS2 | PCSX2 2.8.2 | GPL-3.0 |
  | PS3 | RPCS3 0.0.43 | GPL-2.0 |
  | GameCube e Wii | Dolphin 2609b | GPL-2.0+ |
  | Wii U | Cemu 2.6 | MPL-2.0 |
  | 3DS | Azahar 2127.0.1 | GPL-3.0 |
  | Dreamcast | Flycast 2.7 | GPL-2.0 |
  | Xbox | xemu 0.8.139 | GPL-2.0 |

  - Cada pasta tem `LICENCA-*.txt` e `FONTE-*.txt`, com o link do código-fonte da versão exata.
  - Na primeira vez que um emulador é usado, o Lume o copia para `%APPDATA%\Lume Homebrew\emuladores\<nome>` e o roda em modo portátil. O Dolphin usa `-u` e o RPCS3 usa `RPCS3_CONFIG_DIR`. Assim, configurações e saves ficam todos na pasta do Lume, e nada vai para Documentos.
  - O PCSX2 já vem apontando a BIOS para `roms\ps2\bios`.
  - Na página do console, há os botões **Abrir o emulador** (para configurar BIOS, firmware e controles) e **Usar outro emulador**.
  - O Lume não baixa BIOS, firmware nem jogos. O Switch continua sem emulador incluído.
  - O app ficou com cerca de 560 MB a mais. O instalador tem 396 MB. O portátil de arquivo único (1,05 GB) leva cerca de 30 s para abrir, porque extrai tudo a cada vez. Por isso também existe a **pasta portátil em .zip** (`Lume-Homebrew-Desktop-1.6.0-Portable-Pasta-x64.zip`): descompacta uma vez e abre em cerca de 1 s.
- **Menu do jogo** (Esc, ou Home / Select+Start no controle):
  - **Vídeo**: tela cheia (sim/não), suavização, filtro (nitidez 2x e 4x, contornos suaves, CRT, CRT com curvatura, CRT leve) e resolução interna, quando o núcleo tem essa opção (PS1, N64, PSP...). As escolhas ficam salvas por console.
  - **Controles**: mostra as teclas do teclado (setas, Z = A, X = B, A = X, S = Y, Q/E = L/R, Enter = Start, V = Select, Esc = menu), o controle e o mouse.
  - Em **Controles**, "Trocar teclas e botões" abre a tela de mapeamento. As teclas trocadas valem para todos os jogos do console.
- **Aba FTP do PS4**, no lugar da janelinha antiga:
  - o PC de um lado e o PS4 do outro, cada um com caminho editável e atalhos (`/data/pkg`, USB...);
  - seleção com Ctrl e Shift, duplo clique para abrir pasta e arrastar e soltar entre os lados;
  - envio de pastas inteiras e fila de transferências com progresso, velocidade, Cancelar e a opção "Substituir se já existir";
  - nova pasta, renomear e excluir (no PC, vai para a Lixeira);
  - código em `ftp-manager.js` e `app/ftp-page.js`.

## Novo na 1.5.0: escanear pasta ou disco (inclusive HD externo)

- Na aba **Emuladores**, o botão **Escanear pasta ou disco** procura jogos em todas as subpastas da pasta ou do disco escolhido e põe cada um no console certo.
- Para descobrir o console, o Lume olha, nesta ordem:
  1. o nome da pasta (`snes`, `PS2`, `Nintendo 64`, `Nintendo - Super Nintendo Entertainment System`...);
  2. a extensão que só um console usa (`.sfc`, `.z64`, `.gba`, `.nds`, `.wbfs`, `.nsp`...);
  3. o conteúdo do disco ou do cartucho, para `.iso`, `.bin`, `.cue`, `.rvz` e `.gcz` (PS1, PS2, PSP, GameCube, Wii, Saturn, Mega CD, Dreamcast, Xbox e Mega Drive);
  4. um `.zip` com um único jogo dentro.
- Os arquivos **ficam onde estão**: o Lume não copia, não move, não apaga e não grava nada na pasta escaneada. Ele só guarda a lista em `%APPDATA%\Lume Homebrew\retro\fontes.json`.
- **HD externo**: com o HD desligado, os jogos dele somem da biblioteca, e a pasta aparece como "Desconectado". Ao ligar de novo e clicar em Atualizar biblioteca, eles voltam, sem escanear de novo. Em outro computador, é só escanear o HD lá também.
- Em **Pastas escaneadas**, cada pasta tem os botões "Escanear de novo", "Ver não identificados" e "Tirar da lista". Tirar da lista não apaga nenhum arquivo.
- O que não dá para identificar aparece em "não identificados", com a dica de pôr o arquivo numa pasta com o nome do console.
- Os saves funcionam igual aos dos jogos da pasta do Lume, inclusive na nuvem, porque são guardados pelo nome do jogo.
- A BIOS também é procurada na pasta do próprio jogo e em `bios` ao lado dele.
- Código: `retro-scan.js` (escaneamento e identificação) e `retro.js` (fontes, biblioteca).

## Novo na 1.4.0: Emuladores "completinho", com a foto de cada console

- Os cards da aba **Emuladores** agora são em retrato, com a **foto real do console**, igual ao visual aprovado para o PS4.
  Cada card mostra a sigla, o nome, "Fabricante · Ano" e a quantidade de jogos. As fotos vêm do Wikimedia Commons, com licença livre; os créditos estão no botão "Créditos das fotos".
- São **49 consoles**:
  - **40 rodam dentro do app** (EmulatorJS 4.2.3). Além dos 11 de antes, entram N64, DS, Virtual Boy, SG-1000, Mega CD, 32X, Saturn, PSP, PC Engine, PC Engine CD, SuperGrafx, PC-FX, Neo Geo Pocket e Pocket Color, WonderSwan e WonderSwan Color, Atari 5200, 7800, Lynx e Jaguar, ColecoVision, FinalBurn Neo, Amstrad CPC, ZX Spectrum, ZX81, Commodore 64, Amiga, MS-DOS e Doom (PrBoom).
  - **9 abrem um emulador que você mesmo instalou**: PS2 (PCSX2), PS3 (RPCS3), GameCube e Wii (Dolphin), Wii U (Cemu), 3DS (Azahar), Dreamcast (Flycast), Xbox (xemu) e Switch.
    Na página do console, "Escolher emulador (.exe)" grava o caminho, e "Site oficial" abre o site do emulador.
    O Lume **não baixa nem traz** esses emuladores. Para o Switch, não indica nenhum.
- BIOS: o console que precisa dela mostra o arquivo esperado (por exemplo `lynxboot.img`) e avisa quando ela falta. O Lume não baixa BIOS.
- Código: `retro-consoles.js` (tabela de consoles), `retro.js` (BIOS, emulador externo, PS3 em pasta) e `app/retro-ui.js` (cards).

## Novo na 1.3.0: menu igual ao do PS4

O menu agora é **Loja · Emuladores · Jogos · Filmes**, e o app abre sempre na Loja.

- **Loja**: o catálogo de homebrew e emuladores para baixar. Era a antiga Início.
- **Emuladores**: um card por console. Ao clicar, aparecem os jogos daquele console. A faixa "Saves na nuvem" fica aqui.
- **Jogos**: tudo o que você tem. São os seus backups de todos os consoles e os homebrew baixados, com filtro por console.
- **Filmes**: por último.

Código: `app/nav.js` (troca de abas) e `app/retro-ui.js` (Emuladores e Jogos). Detalhes em `LEIA-ANTES.md`.

## Novo na 1.2.1

A aba "Livros" saiu, a pedido do usuário. Detalhes em `LEIA-ANTES.md`.

## Novo na 1.2.0: saves na nuvem

Usa a **conta Lume, a mesma do PS4**, para levar os saves entre o PS4 e o PC.
Servidor: `work/lume-games/cloud`. O contrato está em `cloud/README.md`.

- Na aba **Emuladores**, a faixa "Saves na nuvem" tem os botões "Sincronizar agora" e "Conta Lume".
- Em "Conta Lume" você entra, cria a conta ou sai dela. Em **Conectar aparelho**, digita o código de 6 letras que aparece no PS4.
- A sincronização roda ao abrir o app, ao fechar um jogo e no botão. **Sem conta conectada, nada sobe.**
- Caminhos na nuvem:
  - o `.srm` do PC vai para `saves/<console>/<jogo>.srm`, o mesmo caminho do PS4;
  - os estados vão para `states/desktop/<console>/<jogo>.state`. Os estados do PS4 não vêm para o PC.
- Regra:
  - se só um lado mudou, copia para o outro;
  - se os dois mudaram, vence o mais novo. Quando a nuvem vence, a cópia do PC fica como `<jogo>.srm.desktop-<data>.bak`. Quando o PC vence, a nuvem guarda a versão anterior.
- O token fica cifrado (safeStorage do Windows) em `%APPDATA%\Lume Homebrew\cloud\conta.json`. A senha não é guardada.
- `LUME_API_URL` troca o servidor; serve para os testes.
- Código: `cloud-sync.js` (processo principal) e `app/cloud-ui.js` (tela).

## Novo na 1.1.0: aba "Jogos" (Lume Retro)

Emulação retrô embutida para os jogos que estão nas pastas do PC.

- Pasta raiz padrão: `Documentos\Lume\roms`, com uma subpasta por console, criada sozinha:
  a lista completa (49 pastas) está em `retro-consoles.js`.
  Dá para trocar a pasta pelo botão "Trocar pasta" (fica salvo em `%APPDATA%\Lume Homebrew\retro\config.json`).
- A biblioteca é lida ao abrir o app e no botão "Atualizar biblioteca". Cards no visual do Lume, filtro por console e busca.
- **Capas**: libretro-thumbnails (`Named_Boxarts`), com o mesmo nome de arquivo que o RetroArch usa
  (`&*/:`<>?\|"` viram `_`). Se o nome exato não existir, procura pelo título sem as (tags), preferindo
  USA/World/Brazil/Europe. Arcade usa o título do MAME (ex.: `pacman.zip` → "Pac-Man (Midway)").
  As capas ficam em cache em `%APPDATA%\Lume Homebrew\retro\covers`.
- **Informações** (gênero em português, desenvolvedora, ano, jogadores e, no arcade, um resumo) vêm de `app/retro/db/<console>.tsv`.
- **Jogar** abre o jogo em tela cheia dentro do app (EmulatorJS local, sem CDN). Teclado e controle funcionam.
  Esc (ou Home / Select+Start no controle) abre o menu: Continuar, Salvar estado, Carregar estado, Reiniciar, Sair.
- **Saves de bateria (SRAM)** gravados por jogo em `%APPDATA%\Lume Homebrew\retro\saves\<console>\<jogo>.srm`
  (a cada 5 s quando mudam, ao pausar e ao sair). Estados em `...\retro\states\<console>\<jogo>.state`.
- PS1: use `.chd`, `.pbp`, `.iso` ou `.bin` de faixa única (ou `.zip/.7z` com cue+bin). BIOS opcional:
  `scph5501.bin` (ou `scph1001.bin`/`scph7001.bin`) na pasta `ps1` ou `ps1\bios`; sem BIOS o núcleo usa a BIOS interna (HLE).
- Arcade: romsets compatíveis com MAME 2003-Plus (MAME 0.78), em `.zip`.

### Licenças da emulação

| Componente | Licença |
|---|---|
| EmulatorJS 4.2.3 (`app/retro/emulatorjs`) | GPL-3.0 |
| fceumm (NES), gambatte (GB/GBC), pcsx_rearmed (PS1), stella2014 (Atari 2600) | GPL-2.0 |
| mgba (GBA) | MPL-2.0 |
| mupen64plus-next (N64), desmume2015 (DS), beetle-vb, yabause (Saturn), beetle-pce/pcfx/ngp/wswan, prosystem, a5200, cap32, vice (C64), puae (Amiga), dosbox-pure, prboom | GPL-2.0 |
| gearcoleco, virtualjaguar, fuse (ZX Spectrum), 81 (ZX81) | GPL-3.0 |
| handy (Lynx) | zlib |
| ppsspp (PSP) | GPL-2.0 ou posterior |
| snes9x (SNES), Genesis Plus GX (Mega Drive/Master System/Game Gear/SG-1000/Mega CD), MAME 2003-Plus e FinalBurn Neo (fliperama), PicoDrive (32X) | **licenças não comerciais** |

O núcleo do 3DO (opera) ficou de fora, porque a licença dele não está clara.

Os textos estão em `app/retro/emulatorjs/licenses/`. Por causa de snes9x, Genesis Plus GX, MAME 2003-Plus, FinalBurn Neo e PicoDrive,
**o Lume Homebrew não pode ser vendido nem usado comercialmente** com esses núcleos.
Os códigos-fonte estão nos repositórios indicados em cada núcleo (github.com/EmulatorJS/...).
As capas da libretro-thumbnails não vêm no app: são baixadas sob demanda para uso pessoal.

---

## Versão 1.0.0

App para Windows que mostra as listas de **homebrew e emuladores** para PS4, baixa os PKG no PC e envia ao PS4 por FTP.
Nasceu como cópia do Lume desktop 2.8.1 (`work/lume-games`), mas é um projeto separado: instala ao lado do Lume original sem conflito.

## O que mudou em relação ao Lume 2.8.1

- **Fontes padrão**: as listas do FPKGi-Catalog-Hub definidas em `app/default-sources.js`.
  **Não há bloqueio**: o botão "Adicionar" continua aceitando qualquer JSON ou item do Internet Archive.
- **Identidade própria**: `lume-homebrew-desktop` 1.0.0, appId `com.lume.homebrew.desktop`, nome "Lume Homebrew",
  atalho "Lume Homebrew", dados em `%APPDATA%\Lume Homebrew`. O atualizador automático fica desligado
  (ele procuraria versões do Lume original); veja `UPDATES_ENABLED` em `main.js`.
- **Downloads mais resistentes** (`downloader.js`, usado pelo `main.js`):
  - até 5 tentativas automáticas (espera de 2 s, 5 s, 10 s, 20 s e 30 s) quando a conexão cai
    (ECONNRESET, ETIMEDOUT, socket hang up, fim antes do tamanho anunciado, HTTP 5xx/408/429);
  - continua do arquivo `.part` com `Range`; se o servidor não aceitar (não devolve 206) ou o arquivo mudar de tamanho, recomeça do zero;
  - um `.part.json` ao lado do `.part` guarda de qual link e de qual tamanho ele é (evita misturar arquivos);
  - queda silenciosa: 60 s sem receber nada conta como queda;
  - confere o tamanho final e a assinatura do PKG (`7f434e54`) antes de renomear o `.part`;
  - Pausar/Cancelar não dispara nova tentativa;
  - a tela mostra "Tentando de novo (2/5)… motivo. Nova tentativa em 5 s."
- **Servidor alternativo pkg-zone**: se o link do feed falhar (ex.: HTTP 403 do akirabox), tenta
  `https://pkg-zone.com/download/ps4/<title_id>/latest`. Se os dois falharem, a mensagem diz o que cada servidor respondeu.
- **Nome do arquivo**: links que terminam em `/latest` viram `Nome [TITLEID].pkg` (antes o arquivo saía com o nome "latest").
- Textos: "Jogos" virou "Homebrew e emuladores" onde fazia sentido; título e marca "Lume Homebrew".

## Como rodar

```powershell
cd work\lume-homebrew-desktop
npm start
```

Se aparecer "Electron failed to install correctly", rode uma vez `node node_modules\electron\install.js` (usa o cache local do Electron).

## Testes (no PC, sem PS4)

Saves na nuvem. Os dois testes sobem o `work/lume-games/cloud/server.js` localmente, numa porta aleatória, e não usam o Railway.

```powershell
node test\test-cloud.js
```

Testa a regra de sincronização: conflitos, `.bak`, jogo aberto, sessão expirada e servidor fora do ar.

```powershell
node test\test-cloud-app.js C:\pasta\com\homebrews-de-teste
```

Abre o app e faz o caminho completo:
1. cria a conta;
2. digita o código do PS4 simulado;
3. baixa o save e abre o jogo com ele;
4. ao fechar o jogo, confere que o save e o estado subiram.

A pasta precisa ter o `ucity.gbc`.

Emulação (Lume Retro):

```powershell
node test\test-emuladores.js
```

Emuladores de PC: para cada console (PS2, PS3, GameCube, Wii, Wii U, 3DS, Dreamcast e Xbox), usa um arquivo falso com o nome do jogo. Confere que o emulador embutido abre com o caminho do jogo e que as configurações ficam na pasta do Lume. Depois fecha o emulador.

```powershell
node test\test-ftp-aba.js
```

Aba FTP: sobe um servidor FTP de teste (`test\ftp-servidor-teste.js`) no lugar do PS4 e testa conectar, listar, enviar pasta e arquivo grande, pular repetido, baixar, nova pasta, renomear e excluir.

```powershell
node test\test-scan.js
```

Escanear pasta: monta um "HD" de mentira com arquivos sintéticos (só cabeçalhos) e confere o console de cada um, as pastas ignoradas e o cancelamento.

```powershell
node test\test-scan-app.js C:\pasta\com\homebrews-de-teste
```

No app de verdade: escaneia um "HD externo" simulado com os homebrews livres misturados em pastas, roda dois jogos direto do HD, "desliga" e "liga" o HD e tira a pasta da lista.

```powershell
node test\test-cores.js
```

Abre o núcleo de cada um dos 40 consoles embutidos no player, com arquivos falsos (não usa ROMs). Confere que o núcleo carrega; no PSP e no DOS, confere também o modo com threads.

```powershell
node test\test-retro-covers.js
```

Confere capas e informações pelo nome do arquivo (cria arquivos vazios só com o nome; não usa ROMs).

```powershell
node test\test-retro.js C:\pasta\com\homebrews-de-teste
```

Abre o app de verdade, lê a biblioteca, roda cada jogo, testa o save de bateria, o menu de pausa (Esc, setas, Enter),
salvar/carregar estado, reiniciar e sair. A pasta precisa ter homebrews livres: `240pee.nes`, `gb240p.gb` e `240pee_mb.gba`
(240p Test Suite, GPL), `ucity.gbc` (µCity, GPL-3.0) e `gridlee.zip` (Gridlee, liberado pelos autores para uso não comercial em mamedev.org).

Downloads:

```powershell
node test\test-download.js
```

Baixa o PS4Vibe (AZIF00001) de verdade e simula: queda no meio, queda silenciosa, servidor sem Range, pausa durante a espera, corpo curto, e o 403 do akirabox caindo para o pkg-zone.

```powershell
node test\test-app-ui.js
```

Abre o app de verdade (perfil descartável), derruba a conexão em 40% e confere que a tela mostra "Tentando de novo" e que o arquivo final está certo. Os prints ficam em `docs/prints/`.

## Como gerar o instalador

```powershell
npm run dist
```

Saída em `build-output\`: `Lume-Homebrew-1.7.0-Instalador-x64.exe` e `Lume-Homebrew-1.7.0-Portable-x64.exe`.

Decisões e histórico: veja `LEIA-ANTES.md`.
