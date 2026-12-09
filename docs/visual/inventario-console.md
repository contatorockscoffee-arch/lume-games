# Inventário funcional da interface do Lume (PS4 e Bartop)

Lista de conferência para a reforma visual: nada daqui pode sumir sem decisão explícita.
**As partes 1 a 7 descrevem a interface antiga. A parte 8 diz onde cada função ficou e como foi conferida.**
Código lido: worktree `lume-reforma`. Abreviações: **core** = `ps4/SDL2/lume_core.cpp`, **retro** = `ps4/SDL2/lume_retro.cpp`, **main** = `ps4/SDL2/main.cpp`. O número depois dos dois-pontos é a linha.
Nenhum catálogo foi aberto; as fotos usam só dados inventados. Nenhum arquivo do repositório foi alterado.

## 0. O que está protegido por contrato

`ps4/COMPATIBILITY-CONTRACT.md` exige aprovação explícita e teste no PS4 para mudar:

- [ ] Ordem das abas no PS4: Loja, Games, ROMs, Downloads, Emuladores, Configurações.
- [ ] Cabeçalho fixo: só L1/R1 trocam de aba. O direcional não sobe até ele. Options e Bola não trocam de aba (exceção: Bola nos cartões de Emuladores volta à Loja). O foco não pode ficar preso na grade.
- [ ] Loja, Games e ROMs mantêm a linha de seções/ordenação e a régua A–Z com L2/R2.
- [ ] A Loja abre em Jogos; a linha Console fica sempre visível em Jogos e ROMs.
- [ ] O e-mail da conta nunca aparece na tela (avatar no topo, apelido em Configurações).
- [ ] A busca usa o teclado do próprio Lume e filtra enquanto se digita.
- [ ] Legível em 1920x1080, sem voltar ao "layout gigante" que cortava o rodapé em TVs com overscan. **Isso disputa espaço com letras maiores.**
- [ ] Contadores do topo são números reais.
- [ ] Só as capas visíveis e algumas linhas à frente ficam na memória; são liberadas antes de um jogo. A decodificação nunca roda no laço dos controles.
- [ ] Mensagens de erro úteis.

Desatualizado no contrato: o filtro "Fonte" (já removido do código) e "três seções" na Loja (hoje são quatro, com Compactados).

## 1. Como a tela é desenhada

### 1.1 Arquitetura
- Tudo é desenhado **pela CPU, em uma thread**, num framebuffer `u32` 0xAARRGGBB. Buffers: `FB` (tela), `BG` (fundo pronto) e `BG_SIDE` (fundo com painel lateral), alocados em `lume_init` (core:3389). Cada um ocupa 8,3 MB em 1920x1080 e 6,2 MB em 1440x1080.
- `lume_render` (core:4152) copia o fundo inteiro e redesenha tudo. **Não há redesenho parcial**, só a marca global `dirty`. `bgDirty` cuida do progresso de fundo: no máximo a cada 250 ms em Downloads e 500 ms nas outras abas (core:3670).
- Laço: `if (lume_tick(dt)) present(); else SDL_Delay(8);` (main:3513-3739). `dt` é limitado a 250 ms. Não há vsync explícito no menu.
- Apresentação: `presentRaw` (main:3076).
  - PS4: `SDL_BlitSurface` + `SDL_UpdateWindowSurface`.
  - Bartop: `lume_linux_blit_menu` / `lume_linux_blit` (`lume_linux_tela.h:96-114`). Cópia direta se o tamanho for igual; senão `SDL_SoftStretchLinear` na CPU. Cada quadro apresentado também alimenta o acesso remoto (`lume_remoto_quadro`).
- O core não usa libc/STL, de propósito.

### 1.2 Resolução
- PS4: sempre 1920x1080.
- Bartop: altura lógica sempre 1080. Largura 1440 quando `largura*2 < altura*3` (4:3 e 5:4), senão 1920 (`lume_linux_largura`). O desenho usa `estreita()` = `SW<1700` (core:668).
- Ajuste `tela_res` escolhe a resolução real; `tela_formato` estica só o menu; `LUME_JANELA=LxA` abre janela de teste.
- Num monitor 800x600 tudo encolhe para 0,556: letra de 13 px vira cerca de 7 px.

### 1.3 Letras
- 12 atlas prontos da Montserrat (`ps4/assets/fonts/*.png` + `.fnt`, cerca de 940 KB): Bold 13, 15, 17, 20, 22, 26, 30, 46; Regular 13, 15, 17, 20. Gerados por `ps4/tools/gen-assets`.
- 198 glifos: Latin-1 e `• – — … ’ “ ”`. Cabem no máximo 16 além do código 255 (core:3409). **Glifo desconhecido some sem aviso**: já acontece com "▶" (core:2186), "→" (main:3127) e emojis do chat.
- Tamanho novo exige atlas novo, item no enum `LF_*` (`lume_core.h:64`), em `FONT_NAMES` (core:247) e no pacote de arquivos.
- Os atlas ficam na memória, mas o texto montado não: cada quadro desenha letra por letra e mede de novo em `wrapText`/`ellipsize`. Kerning só para ASCII.

### 1.4 Primitivas (core:60-223)
- Existem: `fillRect`, `fillRound`, `fillRoundV/H`, `strokeRound`, `glowRound` (brilho e sombra), `softEllipse`, `fillCircle`, `ring`, `line`, `drawImg` (cantos e alfa, sem escala), `resampleCover`, `bakeCardShade`, `text`.
- Transparência: mistura simples por pixel, destino opaco, sem alfa pré-multiplicado.
- Não existem: desfoque, transformação, desenho de imagem com escala, camadas, SIMD explícito. `clipSet` não aninha.
- Capas: **só 120x160 na memória** (`LUME_POSTER_W/H`), até 96 decodificadas. `resampleCover` amplia para o cartão; em detalhes vai a 315x420 e fica borrada. Arte maior muda o formato do cache e a memória.

### 1.5 Animação que já existe
Quase nenhuma: letra grande por 650 ms, aviso por 2,6 s (ambos sem esmaecer), cursor piscando a cada 500 ms (redesenha a tela toda) e progresso a 2-4 Hz. O foco salta; a rolagem é por linha inteira.

### 1.6 Custo medido neste PC
Xeon E5-2678 v3, WSL, `-O2 -march=x86-64-v2`, mediana de 25, só `lume_render`, sem apresentação, dados inventados. Há variação entre rodadas.

| Tela | PS4 1920 | Bartop 1920 | Bartop 1440 |
|---|---|---|---|
| Loja | 10,6 ms | 11,3 | 7,2 |
| Detalhes | 49,9 | 33,4 | 28,7 |
| Busca | 25,8 | 19,2 | 17,4 |
| Downloads | 25,7 | 24,7 | 17,9 |
| Menu de ações | 40,4 | 39,3 | 31,5 |
| Emuladores | 27,0 | 26,8 | 23,3 |
| Jogos de um console | 15,5 | 16,2 | 13,5 |
| Configurações | 18,8 | 25,0 | 19,3 |
| Avatar | 45,1 | 53,0 | 44,6 |
| Conta (QR) | 44,4 | 51,3 | 43,1 |
| Menu durante o jogo | 33,2 | 36,0 | 31,0 |
| Só copiar o fundo | 0,84 | 0,81 | 0,53 |

Cartões sem capa custam bem mais (Loja sem capas: 19-21 ms) por causa de dois degradês em ponto flutuante.

| Operação isolada (1920x1080) | -O2 | -O3 |
|---|---|---|
| Copiar a tela | 0,70 ms | 0,71 |
| Escurecer a tela com o `fillRect` atual | 6,38 | 2,88 |
| Escurecer com laço simples | 1,47 | 0,96 |
| Transição entre duas telas prontas | 6,71 | 1,52 |
| Janela 1200x720: brilho / degradê / borda | 5,31 / 11,63 / 1,26 | 4,91 / 11,10 / 1,04 |
| Painel 640x1080: copiar e escurecer | 2,54 | 1,27 |
| Painel 640x1080 já pronto: copiar | 0,26 | 0,27 |
| 40 capas 131x175 com cantos | 1,28 | 0,99 |
| Brilho do foco | 0,90 | 0,83 |
| Reamostrar 1 capa / 40 capas | 1,79 / 58,5 | 1,74 / 58,3 |

### 1.7 Estimativa nos aparelhos (suposição, não medida)
- PS4 (Jaguar 1,6 GHz): supondo 3-4x mais lento que este PC, uma grade com capas leva cerca de 30-45 ms, sem capas 60-80 ms, e uma tela com janela 120-200 ms. Ou seja, 5 a 30 quadros por segundo.
- Bartop (Pentium G2030): supondo 1-1,5x, cerca de 7-25 ms nas grades e 30-80 ms nas janelas, mais a ampliação na CPU quando a resolução difere. O relatório `linux/relatorio-testes-2026-12-05.md` mediu cerca de 11 ms por quadro na CPU contra 0,2-1,3 ms na GPU.
- O limite para 60 fps é 16,7 ms **com a apresentação incluída**. Redesenhar a tela inteira não cabe no PS4 em nenhuma tela principal; no Bartop só a grade com capas chegaria perto.

### 1.8 O que impede 60 fps
1. Redesenho total, inclusive do que está embaixo de uma janela.
2. Degradê por pixel em ponto flutuante (`lerpC` em `fillRoundV/H`) e raiz quadrada em `glowRound`.
3. Escurecimento da tela refeito a cada quadro.
4. Reamostragem de capas ao mudar foco ou tamanho da grade.
5. Cópia da tela inteira na apresentação (e ampliação na CPU no Bartop).
6. Uma só thread.

### 1.9 O que dá para animar
- **Viável:** guardar a tela parada (já escurecida) e redesenhar só a janela ou o cartão em foco; cartões, painéis e brilhos pré-desenhados; painel deslizando por cópia de faixa pronta; anel de foco, aviso e barra de progresso; degradê calculado por linha.
- **Com ressalvas:** transição curta de tela inteira, só com laço vetorizado e medição no aparelho. No Bartop, camadas pela GPU com o `SDL_Renderer`, já usado durante o jogo (`lume_linux_gpu.h`).
- **Evitar:** desfoque de tela inteira por quadro, paralaxe, zoom contínuo de capa, fundo animado, partículas.
- Animação medida em tempo, não em quadros, e o controle nunca espera por ela.

## 2. Telas, janelas e ações

### 2.1 Peças comuns (core = `ps4/SDL2/lume_core.cpp`)

**Ordem de desenho** (`lume_render`, core:4152): fundo → barra de cima → aba → teclado → rodapé → detalhes (`modal`) → menu de ações (`actMenu`) → atualização (`updOn`, escondida se conta/QR abertos) → avatar (`avOn`) → convite da conta (`acctOn`, escondido se QR aberto) → QR (`pairOn`) → Wi-Fi → Controles → Energia → Acesso remoto → aviso (toast) por cima de tudo. Sincronização de capas modo 1 ou 3 substitui a tela inteira.

| Peça | Onde | O que precisa continuar existindo |
|---|---|---|
| Barra de cima | `drawTopBar` core:1508 | logo + "LUME"; L1/R1 desenhados; abas com contagem "(N)" (menos Configurações e Comunidade; em Downloads N = ativos); aba atual realçada; cápsula da fila ("Fila vazia" / "N downloads" / "Atualizando capas X/Y"; em 4:3 só o número); avatar da conta ou boneco genérico (ciano = conectada sem avatar, cinza = sem conta) |
| Barra do modo emulador | `drawEmuTopBar` core:1427 | na aba Emuladores troca a barra: logo, selo "MODO EMULADOR", "L1 aba anterior / R1 próxima aba" |
| Abas PS4 | `NAV_TABS` core:444 | Loja, Games, ROMs, Downloads, Emuladores, Configurações (abre em Loja) |
| Abas Bartop | `NAV_TABS` core:442 | Loja (de ROMs), Downloads, Emuladores, Comunidade, Configurações (abre em Loja) |
| Painel "SELECIONADO" | `drawSidebar` core:1732 | capa, título (3 linhas), console, gênero, ano • tamanho, jogadores, descrição (5 linhas), dicas Cruz Detalhes / Triângulo Baixar-Jogar-estado; embaixo FILA DE DOWNLOADS com contador, itens ativos antes, "+N na lista • Options para ver tudo", vazio = "Nenhum download ainda…". Dentro de um console: bloco "DURANTE O JOGO" (atalhos L3+R3/touchpad, Options=Start, pastas de saves e estados). Sem itens: "Nenhum jogo neste filtro." |
| Card de jogo | `drawCard` core:1351 | capa ou letra inicial (`coverPlaceholder`), título 2 linhas, sigla do console, tamanho, ícone do estado na fila (baixado, instalado, falhou, baixando), barra de progresso, selo REDE, selo "N op" (opções agrupadas), selos PATCH e DLC, foco |
| Card de console | `drawConCard` core:1805 | foto ou sigla, sigla, nome, fabricante • ano, "N jogos" / "Sem jogos" (apagado) |
| Item da fila | `drawQueueItem` core:1694 | capa, título, estado colorido, tamanho, fila de ROMs/PKG, console, %, barra, velocidade, tempo restante, nota/erro |
| Estados da fila | `dlLabel`/`dlLabelFor` core:692-704 | Baixando, Na fila, Baixado, Instalando, Instalado, Falhou, Pausado, PKG excluído; ROM: Pronto para jogar, Arquivo excluído |
| Aviso (toast) | `drawToast` core:2673; `toast` core:685 | 2,6 s; qualquer parte do app manda (`lume_toast`) |
| Letra grande | `jumpLetter` core:1295 | 650 ms ao pular com L2/R2 |

**Ação principal por estado** (`primaryAction` core:707; Triângulo e botão dos detalhes): fora da fila = Baixar; baixando = Pausar; na fila = Cancelar; pausado = Continuar; baixado = Instalar (PKG) ou Jogar (ROM); falhou/excluído = Tentar de novo/Baixar de novo; instalado = Abrir (se houver código); jogo da biblioteca = Jogar.

**Menu de ações** (`openActionMenu` core:747, `drawActionMenu` core:2030): baixando = Pausar, Cancelar; na fila = Cancelar; pausado = Continuar, Cancelar; baixado = Instalar/Jogar, Excluir, (ROM) Remover do histórico; instalado = Abrir, Excluir PKG (se no disco), Remover do histórico; falhou/excluído = Tentar de novo, Remover do histórico; sempre "Voltar".

**Entrada** (`lume_button` core:3648, `lume_tick` core:3662): direcional repete após 380 ms e depois a cada 85 ms; L2/R2 a cada 160 ms nas abas com A–Z; segunda direção em menos de 60 ms é ignorada (evita pulo na diagonal). Nenhuma outra ação repete ao segurar.

### 2.2 Loja, Games, ROMs (grades; `drawGames` core:1876, `drawFilterRow` core:1602)

- **Loja do PS4** (`TAB_HOME`): 4 seções com contagem (`drawStoreSections` core:1556): Jogos, Compactados, Homebrew e emuladores, ROMs. Fileira CONSOLE (`drawStoreChips` core:1573): em Jogos = Todos, PS4, PS5 (ainda sem itens), PS3, PS2, PS1, PSP; em ROMs = consoles das listas, um por vez; Compactados e Homebrew = frase explicativa; ROMs sem lista = "Nenhuma lista de ROMs ainda: adicione em Configurações > Listas de ROMs". Se não couber, usa siglas e rola com "<" ">".
- **Games** (`TAB_CONTENT`, só PS4): só o já baixado; botões "Todos" + tipos/plataformas que têm itens (`rebuildFilters` core:2925).
- **ROMs no PS4** (`TAB_ROMS`): biblioteca já baixada, um console por vez, carregada sob demanda (`ensureRomConsole` core:2686; estado "carregando" `romLoading`).
- **Loja no Bartop** (mesma aba, `LOJA_ROMS` = true): ROMs para baixar; botões de console com a quantidade ("SNES 120"), na ordem de `lume_ordem_consoles.h`; mantém a posição ao voltar do jogo e quando a biblioteca muda (core:3768-3787).
- **Ordenar** (5 modos, core:629): A–Z, Z–A, Mais novos, Maior tamanho, Ordem da lista. **Busca**: campo mostra o texto atual.
- **Barra A–Z** à esquerda, "#" + 26 letras; L2/R2 pulam só para letras que têm itens e dão a volta; fora de A–Z, volta primeiro para A–Z com o aviso "Ordenado de A a Z".
- **Agrupamento:** um card por jogo; as opções (região, fonte, patch, DLC) ficam nos detalhes. Card de ROM troca para a opção já baixada.
- Filtro de fonte (Archive/Fast) está desligado no código (`hasSourceSel` core:1189 = false): desenho e navegação são código morto.
- Tamanho dos ícones: 10/8/6 por linha (16:9), 7/5/4 (4:3) em `applyGrid` core:675.

### 2.3 Emuladores (`TAB_LIB`, tela cheia)

- Nível 0, consoles (`drawConsoles` core:1838): 7/6/5 por linha (4:3: 5/4/3), 2 linhas + a terceira cortada, barra de rolagem; título com total de jogos. Vazio: "Nenhum jogo na biblioteca ainda" + `romHint` + dica da opção "Mostrar emuladores sem jogos".
- Nível 1, jogos do console (`drawGames` com `libLevel`=1): grade, painel com "DURANTE O JOGO"; estado carregando `conLoading` até `lume_console_loaded` (core:3785).
- Entrar/sair avisa o app (`LUME_ACT_EMU_ENTER/LEAVE`, `CONSOLE_OPEN/CLOSE`), que carrega e libera memória. Uma transição animada não pode atrasar nem repetir esses pedidos.

### 2.4 Configurações: lista completa (`SETTINGS` core:492, `CLOUD_LABEL` core:521)

| Chave | Rótulo | Opções (padrão em negrito) | Onde |
|---|---|---|---|
| grid | Tamanho dos ícones | **Pequeno**, Médio, Grande | todos |
| emu_empty | Mostrar emuladores sem jogos | Não, **Sim** | todos |
| smooth | Suavização da imagem (anti-serrilhado) | **Desligada**, Ligada, Nítida suave | todos |
| scale | Tamanho da imagem | Proporção original, **Pixels inteiros**, Esticar na tela | todos |
| scanlines | Efeito de TV antiga (scanlines) | **Desligado**, Leve, Forte | todos |
| zip_rom | Extrair .zip das ROMs baixadas | **Só quando precisar**, Sempre, Nunca | todos |
| hud | Contador na tela durante o jogo | **Desligado**, FPS, FPS e temperatura | todos |
| som | Saída de som | **P2 (placa-mãe)**, HDMI (TV) | Bartop; reabre o Lume |
| tela_res | Resolução da tela | **Automática** + 8 resoluções | Bartop; reabre |
| tela_formato | Formato do menu na tela | **Automático**, Esticar na tela toda | Bartop; reabre |
| remoto | Acesso remoto pelo computador | Desligado, **Ligado** | Bartop |

Coluna da direita: Seu perfil (apelido/avatar); Conta Lume / Archive; Sincronizar saves agora; Copiar saves para o pendrive; Listas de ROMs; Atualizações do Lume; e só no Bartop Controles sem fio, Wi-Fi, Reiniciar ou desligar. Cada linha tem valor vivo (`cloudVal`, `wifiLinha`, `ctlLinha`) e texto de ajuda. As chaves são o formato do arquivo salvo: não renomear nem reordenar valores. A linha Atualizações manda 5, não 4 (`cloudGameOf` core:540).

### 2.5 Janelas

| Janela | Desenho | Conteúdo, botões e estados |
|---|---|---|
| Escolha o seu avatar | `drawAvatarPicker` core:1449 | 16 avatares 8x2 com nome; atual e foco diferentes; Cruz Salvar na conta, Círculo Voltar; fecha se a conta desconectar |
| Entrar na conta (QR) | `drawPair` core:3982 | QR ou "Gerando o código…", endereço, 3 passos, código em 3+3, estado em texto vivo; Círculo Cancelar (`LUME_ACT_PAIR_CANCEL`) |
| Conecte sua conta | `drawAccount` core:4013 | aparece ao abrir sem conta e ao baixar sem conta; 3 vantagens; Cruz Entrar ou criar conta; **Bartop:** Triângulo abre o Wi-Fi |
| Atualização | `drawUpdate` core:4076 | versão nova, versão atual, O QUE MUDOU (4 linhas), Instalar agora / Depois; texto próprio por aparelho (PS4: instalar o PKG pelo GoldHEN); **Bartop após instalar:** Reiniciar agora / Depois |
| Acesso remoto (Bartop) | `drawRemote` core:4062 | nome do PC, código 3+3 para comparar, Autorizar / Recusar; **foco começa em Recusar** (core:3851) |
| Carregando jogo | `lume_draw_loading` core:3931 | logo, CARREGANDO, título, detalhe (download/extração/BIOS) |
| HUD | `lume_draw_hud` core:3961 | FPS e temperatura; cabe em 760x130 a partir de (24,20): lume_retro limpa só essa área |
| Aviso no jogo | `lume_draw_osd` core:3972 | canto de cima à direita; sem corte de texto |


### 2.6 Textos de estado das grades (`drawGames` core:1931-1956)

Carregando os jogos de X…; A Loja ainda está vazia (Bartop) / Nenhuma ROM ainda (PS4); Sua biblioteca está vazia; Nada encontrado com esse nome; Nada aqui ainda (Games); Ainda não há itens de X; Nenhum compactado na Loja ainda; Nenhuma lista de ROMs ainda; Nada encontrado. Todos com uma segunda linha que diz o que fazer. A linha ao lado do título mostra quantidade, busca ativa, emulador usado (nível 1) e atalhos.

### 2.7 Downloads (`drawDownloads` core:2005)

Resumo das duas filas (PKG e ROMs, com as pastas); 5 linhas de 124 px com rolagem; em andamento primeiro, depois histórico do mais novo para o mais velho (`dlOrder` core:1997). Vazio: "Nada baixado ainda…". Cima/baixo escolhe; Cruz abre o menu de ações, que também mostra a nota/erro em até 5 linhas. Não há estado de erro de rede da tela: o erro fica em cada item. A ordem muda enquanto a pessoa navega (a seleção é por posição, não por item).

### 2.8 Configurações (`drawSettings` core:2055)

Duas colunas; ajuda da linha em foco embaixo da coluna esquerda (uma linha cortada em 16:9, duas em 4:3); tabela de pastas e "Sobre" com a versão (PS4: 7 linhas; Bartop: 2); bloco DURANTE O JOGO (PS4: 7 linhas; Bartop: 3). Controles: cima/baixo, esquerda/direita trocam de coluna mantendo a altura, Cruz = próximo valor ou abrir, Triângulo = valor anterior.

### 2.9 Detalhes do jogo (`drawModal` core:2141)

Capa 315x420; console • gênero • ano; título 2 linhas; 3 etiquetas (tamanho; jogadores; origem: "Seu backup", "No servidor (rede)", "Fila de ROMs", "Homebrew autorizado", "Roda no emulador", "Cópia própria"); descrição 4 linhas. Com opções agrupadas: janela maior, "Opção N de M", lista de 6 visíveis (tipo • fonte • tamanho • região • versão • estado na fila) e "1–6 de N". Progresso quando baixa ou instala. Botões: ação principal (Triângulo) e Voltar. Cima/baixo trocam a opção e dão a volta; esquerda/direita trocam o botão; Cruz confirma; Círculo fecha. A capa de uma opção sem capa vem de outra do mesmo grupo.

### 2.10 Teclados

| Teclado | Onde | Teclas |
|---|---|---|
| Busca | `drawKeyboard` core:2241, `kbPress` core:2304 | 4 fileiras de 10 + Espaço, Apagar, Limpar, Pronto; filtra a cada letra e mostra "N resultados"; Quadrado apaga, Triângulo espaço, Círculo ou Options fecham (a busca fica); esquerda/direita dão a volta; a grade fica visível atrás |
| Mensagem (Comunidade) | o mesmo, `kbChat` | fileiras com . , ? !; "Enviar" no lugar de Pronto; Options envia; Círculo fecha e guarda o rascunho; maiúscula automática; até 480 caracteres; não tem acentos |
| Senha do Wi-Fi (Bartop) | `drawWifi` core:2486 | 3 páginas (abc, ABC, #+=); L1 ou Triângulo = maiúsculas, R1 = símbolos, Quadrado apaga, Options conecta, Círculo volta; senha visível; mínimo 8 |
| Teclado do sistema do PS4 | main.cpp | usado em Listas de ROMs (ver 2.15) |

### 2.11 Comunidade (só na navegação do Bartop; o código compila nos dois) `drawCommunity` core:2367, `commPress` core:2347

Estados: sem conta (Cruz entra), carregando, pronto, aceitar regras (lista de até 10; Cruz aceita), sem permissão. Pronto: salas à esquerda (#nome, "N aqui", tema, até 40), mensagens à direita (até 150; a nova embaixo; apelido, hora, as minhas em destaque, 6 linhas cada). Cruz abre a sala, Círculo volta às salas, cima/baixo rola, Triângulo ou Cruz escreve, Quadrado atualiza. Vazios: "Nenhuma sala ainda.", "Escolha uma sala…", "Nenhuma mensagem ainda…".

### 2.12 Janelas só do Bartop

- **Wi-Fi** (core:2437-2526): procurando, lista (4 barras, nome, Conectado/Salva/Não compatível/Com senha/Aberta), "N de M", conectando, erro no aviso. Cruz conecta (pede senha se preciso), Triângulo esquece rede salva, Quadrado procura, Círculo fecha e avisa o app. Enquanto ocupado só anda e fecha. Abre também pelo convite da conta.
- **Controles sem fio** (core:2534-2570): abrir já procura; instruções PS4, PS5, PS3, Outros; lista com conectado, bateria, final do endereço; Cruz procura de novo, Triângulo esquece (recusa se estiver ligado), Círculo fecha e a procura continua.
- **Reiniciar ou desligar** (core:2574-2596): Reiniciar, Desligar, Cancelar. **O foco começa em Cancelar.**
- **Acesso remoto**: entra por cima de tudo, inclusive da sincronização na entrada do controle. **O foco começa em Recusar.**

### 2.13 Sincronização de capas (`drawSync` core:2643)

Modo 1, tela cheia na primeira abertura: "Preparando sua biblioteca", barra, X de Y capas, %, falhas, até 8 capas recentes; Círculo pula. Modo 3, erro: Cruz tenta de novo, Círculo continua sem capas. Modo 2: só a cápsula da barra de cima.

### 2.14 Mapa de botões por contexto (`press` core:2738)

Prioridade da entrada: remoto > sincronização > Wi-Fi > controles > energia > (Triângulo no convite = Wi-Fi) > QR > convite > atualização > **L1/R1 (trocam de aba e fecham detalhes, menu, teclado, avatar)** > menu de ações > detalhes > teclado > avatar > Comunidade > aba.

| Contexto | Cruz | Círculo | Quadrado | Triângulo | L2 / R2 | Cima na 1ª linha |
|---|---|---|---|---|---|---|
| Loja/Games/ROMs, grade | detalhes | sobe para os filtros | busca | ação principal | letra anterior / seguinte | filtros |
| Seções da Loja (PS4) | desce para Console | volta à grade | busca | – | letras | – |
| Filtros | aplica e vai à grade; Ordenar; Buscar | grade | busca | aplica | letras | seções (Loja PS4) |
| Emuladores, consoles | abre (vazio: aviso da pasta) | volta à Loja | atualiza biblioteca | abre | – | – |
| Emuladores, jogos | detalhes | volta aos consoles | atualiza biblioteca | joga | próximo console / ordenar | filtros |
| Downloads | menu de ações | – | – | – | – | – |
| Configurações | muda / abre | – | – | valor anterior | – | – |

Em Games, andar nos filtros já aplica; na Loja e em ROMs só Cruz aplica; nas seções da Loja esquerda/direita já aplicam. Cada aba guarda posição e filtro (`tabSel`, `tabFilter`); a busca é apagada ao trocar de aba (core:2696).

**Incoerências que já existem (decidir, não copiar):**
1. "Options para ver tudo" no painel da fila (core:1778): Options não faz nada (core:2808).
2. O cabeçalho `lume_core.h` diz que o convite da conta fecha com Círculo e Quadrado; no código a conta é obrigatória e só Cruz funciona (core:2756). No Bartop também Triângulo.
3. A janela do avatar não tem rodapé próprio: aparecem as dicas de Configurações.
4. O rodapé é desenhado antes das janelas e fica escurecido por elas, menos nas janelas do Bartop, que o redesenham por cima (core:4168-4170).
5. Círculo nos consoles do Bartop chama `setTab(TAB_HOME)`, que só vira Loja por causa do `normalizeTab`.
6. `drawHome` (core:1974) nunca é chamada (`isGridTab` inclui `TAB_HOME`). Também mortos: seletor de fonte, seletor "Console:", `LUME_CLEAN_BUILD` = 0.
7. core:1899 tem texto com acento corrompido, num caminho morto.
8. Textos que dizem "PS4" aparecem no Bartop (sincronização core:2650, convite core:4022-4039, ajuda da conta e do contador).

### 2.15 Laço do app, telas que bloqueiam e teclado do sistema (main.cpp)

Ordem do laço (main:3513-3739): eventos e controles; capas das threads (`pumpCovers(3)`); sincronização; comunidade, Wi-Fi, controles e acesso remoto (Bartop); fila de ações; busca antecipada de capas a cada 100 ms; pareamento; nuvem a cada 1 s; convite da conta 2,5 s depois de abrir, se não houver conta; aviso de atualização; `lume_tick`.

Telas de espera (`lume_draw_loading`), que travam a thread principal e portanto **não animam hoje**:

- [ ] "Lume Games / Abrindo a sua biblioteca…" (main:3359)
- [ ] "Lendo os jogos deste console…" (main:3190)
- [ ] "Sincronizando os saves com a nuvem…", até 15 s antes do jogo (main:3154)
- [ ] "Lista de ROMs / Baixando a lista…" (main:3300)
- [ ] "Capas novas" / "Lista de jogos nova": reabre sozinho quando ocioso (main:3647)
- [ ] Bartop: "Aplicando a configuração / O Lume reabre em instantes" (main:3109)
- [ ] Bartop: "Reiniciando o Bartop" (main:1693)
- [ ] "Preparando o emulador…" (retro:2285) e título do jogo + console (retro:2304)

Outros comportamentos:

- [ ] Teclado do sistema do PS4 para o endereço da lista de ROMs (`openListKeyboard`, perto de main:3279). Enquanto aberto, `waitImeDialog` (main:3233) redesenha a cada 16 ms. `openSearchKeyboard` (main:3258) parece não ser mais chamado.
- [ ] Desvincular a conta pede um segundo Cruz em até 4 s (`cloudAction`, main:3123). A mesma função sincroniza e copia para USB (bloqueia).
- [ ] Baixar sem conta abre o convite e mostra um aviso (main:3604).
- [ ] Mensagens da linha de atualização (main:3621-3626).
- [ ] PS4: abrir aplicativo instalado (`launchApp`, main:3309).
- [ ] Avisos: limite de 20 PKG na fila, item já na fila, já na fila por outra fonte, jogos encontrados no servidor, itens novos no catálogo, estados da atualização.


## 3. Menu dentro do jogo (L3 + R3)

Arquivo `ps4/SDL2/lume_retro.cpp` (retro). Abre com L3+R3 ou touchpad por mais de 1 s (retro:2204-2206), só pelo controle 1.

### 3.1 Caminho do desenho

1. A thread do emulador pede o menu (`emuMenuReq`) e fica parada (retro:2207-2210). A thread principal é a única que fala com a tela (aviso em retro:2030-2032: com outra thread o menu travava).
2. `audioStop()`, e `scaleToFb()` (retro:1404) amplia o último quadro (`cv[]`, ARGB pequeno) para o framebuffer da interface, com as opções de tamanho, suavização e TV antiga.
3. `pauseMenu` (retro:1803) guarda uma cópia inteira desse quadro (`snap`, 8,3 MB em 16:9, 6,2 MB em 4:3).
4. A cada mudança, `drawMenu` (retro:1665) recopia `snap`, chama `lume_draw_game_menu` (core:3940) e `presentFn()` (= `presentRaw` de main.cpp:3076).
5. O laço lê o controle a cada 16 ms (`SDL_Delay(16)`) e **só redesenha quando algo muda**.

`lume_draw_game_menu`: véu escuro de alfa 175 na tela toda, janela central de 900 px com brilho, linhas de 64 px. A interface já desenha por cima de um quadro parado; o jogo já aparece escurecido atrás.

### 3.2 Como o quadro do jogo chega ali

| | Jogando | Com o menu aberto |
|---|---|---|
| PS4 | `presentBuffer` (retro:2138): CPU amplia direto na superfície da janela, com 3 threads (2 auxiliares + a principal) | `cv` → framebuffer → `snap` → menu → cópia para a janela |
| Bartop, emulador por software | `presentGpu` (retro:2115): quadro pequeno vira textura, a placa amplia; HUD e aviso são camadas com transparência | volta ao caminho da CPU: `scaleTo` + `SDL_SoftStretchLinear` quando a tela não é do tamanho do desenho |
| Bartop, emulador que usa OpenGL (N64…) | o emulador desenha numa área invisível, `glReadPixels` traz para a CPU (`lume_gl_ler`, lume_linux_gl.h:280), vira `cv` e segue como os outros | igual ao software: o quadro já está em `cv` |

Não existe caso especial de OpenGL no menu: todo quadro passa por `cv`. Se a placa falhar uma vez, o Bartop usa a CPU até fechar (retro:2127).

### 3.3 Itens (ordem de retro:1814-1821)

| Item | Aparece | Ação |
|---|---|---|
| Continuar | sempre | Cruz; Círculo e touchpad fazem o mesmo em qualquer linha |
| Salvar estado / Carregar estado | sempre | abre 9 espaços com data e hora; carregar recusa vazio ("Este espaço está vazio…"); começa no último espaço usado |
| Trocar disco (agora: N de M) | jogo com mais de um disco | vai para o próximo |
| Jogadores: < modo > | console com multitap (`lume_jogadores.h`) | esquerda/direita/Cruz |
| Botões do controle | sempre | submenu |
| Suavização, Tamanho, TV antiga | sempre | muda e **mostra o efeito no jogo na hora** |
| Contador na tela | sempre | Desligado, FPS, FPS e temperatura |
| Abertura do console: < Ligada / Desligada / Ligada (falta a BIOS) > | PS1, GB, GBC, GBA, Mega Drive, Master System, Game Gear, Jaguar (`lume_abertura.h`) | vale na próxima abertura; rodapé próprio |
| Opções do emulador | sempre | submenu com as opções do core (nomes em inglês, até 256); sem opções: aviso |
| Reiniciar o jogo | sempre | **sem confirmação** |
| Sair do jogo | sempre | **sem confirmação**; grava o save |

Rodapé: atalhos + temperatura (no Bartop o texto de falha ainda diz "o PS4 não informou"). Até 14 itens, 9 visíveis, sem indicador de rolagem. A lista dá a volta.

**Botões do controle** (`buttonsMenu` retro:1733): Valer para (todos / só este console); 12 funções (B, A, Y, X, L, R, L2, R2, L3, R3, Start, Select) para 13 valores (12 botões + Nenhum), com "(também em X)" quando há conflito; Inverter Cruz e Bola; Restaurar padrão; Voltar. Grava ao sair. **Opções do emulador** (`coreOptionsMenu` retro:1700): grava ao sair.

**Avisos depois de fechar** (`osd`, 2 s): estado salvo/carregado/falhou, jogo reiniciado, disco N de M, botões trocados, e "Menu: L3 + R3 ou segure o touchpad" ao abrir o jogo. Um `osd` chamado com o menu aberto só aparece depois de voltar ao jogo (e some se passar de 2 s): hoje os avisos de "Cruz e Bola trocados" quase nunca são vistos.

**Download de jogo da rede** (`dlDraw` retro:1889): tela CARREGANDO com %, MB, MB/s e "Bola cancela".

### 3.4 O que falta para o painel translúcido à esquerda

Pouco de arquitetura, quase tudo desenho:
1. Trocar `lume_draw_game_menu` por um painel com largura fixa à esquerda e véu só nele (ou degradê). `roundShape` e `fillRect` já misturam com o fundo. O resto da tela fica sem véu, então as opções de imagem são vistas de verdade.
2. A assinatura recebe só textos prontos ("Suavização:  < Ligada >"). Para rótulo à esquerda e valor à direita, grupos, ícones e rolagem, passar uma estrutura (rótulo, valor, tipo, ligado) e também `first`/`n`. Há três chamadores: menu, opções e botões, mais os espaços.
3. Como só a faixa esquerda muda, recopiar e redesenhar **só a faixa** (`snap` por linhas de ~640 px = um terço da tela). A apresentação ainda manda a tela toda.
4. Desfoque de vidro: calcular **uma vez** ao abrir, na faixa, e guardar. Refazer quando tamanho, suavização ou TV antiga mudarem (retro:1840 refaz `snap`).
5. Entrada deslizando: o laço precisa redesenhar enquanto anima (hoje só com `redraw`) e usar o relógio, não a contagem de quadros. Na saída, animar antes de liberar `emuMenuReq` e manter `inputBlocked = true`, senão o botão de fechar vai para o jogo.
6. Bartop, melhor caminho: manter `presentGpu` para o jogo e subir o painel como mais uma camada (`lume_gpu_camada` já faz transparência com textura). Aí deslizar custa quase nada. Hoje `camada` tem 2 posições. O `lume-botao foto` e o acesso remoto leem o framebuffer no menu (`fotoMenu` retro:1675) e teriam de ler o resultado composto.
7. O quadro pode mudar de tamanho ao pausar no Bartop: jogando, o retângulo é calculado na resolução real (`W`,`H`, com regra especial abaixo de 720 linhas em `lume_imagem.h`); no menu, em 1440x1080 ou 1920x1080. Com o véu escuro quase não se nota; sem ele, o jogo "pula". Resolver com o item 6 ou passando o mesmo retângulo.
8. Sem memória para `snap` (`malloc` pode falhar), `drawMenu` desenha por cima do menu anterior: com transparência, o painel ficaria cada vez mais escuro. Precisa de saída própria (refazer com `scaleToFb`).
9. Jogo 4:3 em TV 16:9 tem faixa preta de 240 px: o painel cobre a faixa e parte do jogo. Em 4:3 cobre só jogo.

## 4. Testes que dependem de desenho, ordem ou texto

| Teste | Depende de | O que quebra |
|---|---|---|
| `linux/tests/tela/teste-4x3.cpp` + `esperado-4x3.txt` (roda em `test-linux-config.sh:535`, com AddressSanitizer) | desenho, ordem | procura a borda rosa/roxa do painel direito na linha y=600, a 40-90 px da beira (`painel_na_tela`); Configurações = uma aba à esquerda da Loja (L1); direita + 12 baixos = Reiniciar ou desligar; acima Wi-Fi; acima Controles; teclado da senha começa em "q", L1/R1/Quadrado/Options; foco inicial em Cancelar |
| `linux/tests/loja/teste-grupos.cpp` e `ps4/tests/test_roms_grupos.cpp` (linha 18) | **pixel exato** | lê o ponto x=460, y=290 para saber se a capa dos detalhes é a vermelha (janela em 360,150; capa em +40,+40) |
| `linux/tests/loja/teste-loja.cpp` | ordem | cima, direita, Cruz, direita = segundo console e segundo jogo; Emuladores = 2 x R1 a partir da Loja; Triângulo = ação principal; Cruz nos detalhes = ação principal |
| `linux/tests/remoto/teste-janela.cpp` | ordem | foco inicial em Recusar; esquerda = Autorizar; repetir o mesmo código não muda o foco |
| `test-linux-config.sh:118` | **texto do código** | linha exata `NAV_TABS[] = {TAB_ROMS, TAB_DOWNLOADS, TAB_LIB, TAB_COMM, TAB_SETTINGS};` |
| `test-linux-config.sh:155` | texto do código | `lume_ordem_consoles(tot, nomes, tem, nSys, ordem)` em lume_core.cpp |
| `test-linux-config.sh:228` | texto do código | a expressão exata da dica "Jogar" em `drawSidebar` (core:1751) |
| `test-linux-config.sh:317` | texto do código | início das linhas de `SETTINGS` do Bartop (som, tela_res, tela_formato) |
| `test-linux-config.sh:341-344`, `562` | texto do código | a condição do laço em main.cpp (`lume_tick(dt) \|\| lume_linux_foto_pedida() \|\| …`), `fotoMenu()` até 3 linhas depois de `menuButtons(`, e `lume_remoto_pede_quadro()` até 6 linhas depois de `fotoMenu()` |
| `test-linux-config.sh:560` | texto | ajuda das 4 opções do Bartop com até 115 letras (cabem na fonte de hoje; **letra maior exige limite menor**) |
| `test-linux-config.sh:586` | texto do código | `if (presentGpu(idx)) return;` |
| `linux/tests/gpu/teste-gpu.c` | desenho | ampliação e transparência das camadas pela placa |
| `ps4/tests/test_botoes.c`, `test_estados.c` | texto | nomes de funções/botões e "Espaço N: …" |
| `linux-app.yml:49-73` | nada visual | abre em 800x600, 1360x768 e 1920x1080, sem rede, e guarda as fotos; só exige que a de 800x600 não esteja vazia. Ninguém compara imagem |
| `ps4.yml` / `testes-ps4.yml` | – | não desenham tela; compilam o PS4 |

Não há teste de imagem das telas, do menu do jogo, de texto cortado nem de tempo de desenho. O programa da parte 6 serve de base.
Ferramentas como `lume-botao` e o acesso remoto do computador também andam por botões: mudar a ordem muda roteiros de uso.

## 5. Dívida visual

### 5.1 Cores e medidas fixas
- 259 chamadas `rgba(` com números, 45 `glowRound` e 69 `strokeRound` no core, contra só 9 cores nomeadas (core:29-37).
- O visual de janela (degradê 26,24,66 para 13,13,36; borda violeta-ciano; fundo 3,4,14) está copiado em cerca de dez funções: `drawModal`, `drawActionMenu`, `drawAvatarPicker`, `drawPair`, `drawAccount`, `drawJanela`, `drawWifi`, `drawControles`, `drawEnergia`, `drawKeyboard`, `lume_draw_game_menu`.
- A cor do ícone Bola varia (255,96,128 e 255,110,120).
- Posições fixas: `GY=270`, `SX=w-408`, `SY=118`, painel 344x886, `FOOT_Y=1016` (e `1016` repetido), `TOP_H=96`, filtros em y=210, `GX+709/680`, correções `1920-SW` (core:1931-1956), janelas de 760 a 1320 de largura, linhas de 136 em Downloads.
- `drawHome` não é usada.

### 5.2 Letra pequena (menos de 24 px em 1080p)
Só B26, B30 e B46 passam de 24 px. Depois de core:1330 são 200 chamadas abaixo disso: B13 25, R13 9, B15 19, R15 25, B17 35, R17 39, B20 23, R20 15, B22 10. Acima: B26 15, B30 10, B46 19.
Piores: tamanho e selo do cartão (13), versão no rodapé (13), título do cartão (15), ajuda de Configurações (15), tabela de pastas (15), painel lateral (13-17).

### 5.3 Texto cortado, colado ou sobreposto
Visto nas fotos:
- Emuladores > jogos do console em 4:3: a última coluna encosta no painel lateral e o brilho passa por cima (`applyGrid`, core:678, usa `gw = SX-64`). Pelo código, vale também para Médio/Grande em 16:9. Foto `bartop-4x3\11b-console-jogos.png`.
- Configurações: a ajuda fica colada em "PASTAS NO PS4/BARTOP". No Bartop a tela está cheia (11 + 9 linhas) e **não rola**.
- Loja em 4:3: a linha Console mostra só uns 3 consoles; o título em duas linhas corta muitos nomes.

Deduzido do código, conferir:
- `hint()` no rodapé não tem limite; com 7 dicas em Emuladores 4:3 quase enche a linha. A versão no PS4 é desenhada sem checar espaço.
- Sem limite de largura: rótulos e valores de Configurações, textos à direita em `drawEnergia`, horários em `drawCommunity`, etiquetas de detalhes (jogadores), passos do QR, segunda linha de `lume_draw_osd` e `lume_draw_loading`.
- Regras da comunidade: 10 regras de 3 linhas não cabem no painel de 600 px. Em 4:3 o teclado cobre quase toda a conversa.
- O aviso cobre as últimas linhas de Configurações no PS4.
- O texto de falhas da sincronização fica entre outros dois na mesma linha.
- A quebra de linha é só por espaço: endereço longo vira "…".

### 5.4 Aparência retrô/neon
Brilho ciano/violeta/rosa em quase tudo, bordas em degradê, grade de linhas no fundo (core:1321), legendas ciano em maiúsculas espaçadas, botões em pílula, selo "MODO EMULADOR", cartões de console tingidos com marca-d'água.

### 5.5 Nomes misturados
"LUME RETRO" na sincronização, "Lume Games" e "Lume Bartop" no resto; "Círculo" e "Bola"; textos e caminhos de PS4 (fila de PKG) no resumo de Downloads do Bartop.


## 6. Como fotografar as telas neste PC, sem aparelho

Pasta: `PASTA-DE-TRABALHO/prev2` (cópia; a `prev` original não foi mexida).

- `r.sh` + `p.cpp` (auxiliares antigos, apontados para `lume-reforma`): **funcionam**. Compilam com ASan. 15 telas do PS4 saíram idênticas à base `core-antes.cpp`; das 16 do Bartop, 7 diferem porque a base é de um core mais antigo.
- `novo.sh` + `novo.cpp` (novos): fotografam mais telas com ASan/UBSan e depois medem em `-O2`.
- `prim.sh` + `prim.cpp`: medem as primitivas; resultado em `prim.txt`.

```
MSYS_NO_PATHCONV=1 wsl -d Ubuntu -- bash PASTA-DE-TRABALHO/prev2/novo.sh </dev/null
```

Leva alguns minutos. `LUME_REPO` troca o repositório e `LUME_SAIDA` a pasta de saída: **use outra saída para o "depois"**, senão as fotos do "antes" são sobrescritas.

Fotos atuais em `PASTA-DE-TRABALHO/antes`:

| Pasta | Tamanho | Fotos |
|---|---|---|
| `ps4` | 1920x1080 | 33 |
| `bartop-16x9` | 1920x1080 | 40 |
| `bartop-4x3` | 1440x1080 | 40 |

Os dados (jogos, capas, contas) são gerados pelo programa; letras, logo, avatares e fotos dos consoles vêm de `ps4/assets`.

Limite: só `lume_core.cpp` é compilado. Os fluxos de `main.cpp` e `lume_retro.cpp` não rodam; o menu durante o jogo é desenhado pela função real sobre um quadro inventado. Para o app de verdade, `linux-app.yml` já o abre em Xvfb em 800x600, 1360x768 e 1920x1080, sem rede.

## 7. O que não deu para determinar
- Tempo real por quadro no PS4 e no Bartop (só estimativa).
- Se `SDL_UpdateWindowSurface` espera o vsync no menu, em cada aparelho.
- Se o SDL do PS4 oferece desenho pela GPU que sirva ao menu.
- Memória livre no PS4 para camadas extras ou capas maiores.
- Comportamento com catálogo e capas reais (não olhado, por privacidade).
- Quanto as TVs do dono cortam nas bordas. Pelo GUIA.md, a 2.5.x não foi testada num PS4 real.

## 8. Onde fica agora (reforma visual)

Como foi conferido:
**D** = desenhado e conferido nos pontos da imagem (`ps4/tests/telas`, nos dois temas; PS4, Bartop 16:9 e 4:3).
**T** = executado num teste (navegação em `telas.cpp`, `linux/tests`, `ps4/tests`).
**L** = só lido no código (compila no GitHub). **A** = precisa ser visto no aparelho.

O `linux-app.yml` também usa o programa de verdade do Bartop em 800x600 e 1920x1080 (`linux/tests/app/roteiro.sh`), sem rede e com jogo inventado:
abrir pela estante, menu do jogo, salvar e carregar estado, cancelar e confirmar Sair, passar por todas as abas, foto pela rede e medição de fluidez.
O PS4 só é compilado e desenhado em teste; o programa dele não roda fora do console.

### 8.1 Contrato (parte 0)

| Função | Onde fica agora | Conferido |
|---|---|---|
| [x] Ordem das abas | Jogos, Loja, Emuladores, Downloads, (Bartop: Comunidade,) Ajustes; abre em Jogos (aprovado pelo dono) | D T |
| [x] Só L1/R1 trocam de aba; foco nunca preso | igual; Bola não sai mais da aba em Emuladores | T |
| [x] Régua A–Z com L2/R2 | Jogos, Loja e jogos de um console; na estante, só a letra grande | D T |
| [x] Loja do PS4 abre em Jogos, com a linha Console | igual, com 4 seções | D T |
| [x] E-mail escondido | avatar no topo, apelido em Ajustes | D L |
| [x] Busca com o teclado do Lume | Quadrado, ou o botão Buscar | D T |
| [x] Margens para TV que corta a borda | margem em todas as telas, textos a partir de 24 px | D A |
| [x] Contadores reais | ao lado do título, em cada console e na aba Downloads | D T |
| [x] Capas só da parte visível, soltas antes do jogo | igual; mais as cópias no tamanho da tela, com limite | T A |
| [x] Mensagens de erro úteis | aviso embaixo e na linha do download | D |

### 8.2 Peças e grades (2.1, 2.2, 2.6)

| Função | Onde fica agora | Conferido |
|---|---|---|
| [x] Fila no topo e no painel | número na aba Downloads; atualização de capas não aparece mais no topo, só a tela da primeira abertura | D |
| [x] Painel "SELECIONADO" | estante (nome, console, ano, tamanho, ação) e Detalhes (gênero, jogadores, descrição) | D |
| [x] Atalhos "DURANTE O JOGO" | Ajustes, Pastas e ajuda; e aviso ao abrir o jogo | D |
| [x] Selos do cartão | estado da fila e favorito na capa; tamanho, rede, patch, DLC e número de opções em Detalhes | D |
| [x] Estados e ações da fila, menu de ações | Downloads e botão principal de cada jogo | D T |
| [x] Repetição do direcional e proteção da diagonal | iguais (380/85, 160 e 60 ms) | L A |
| [x] Games e ROMs (PS4) | Jogos: Todos, Favoritos, Da Loja, consoles e plataformas | D T |
| [x] Loja do Bartop, consoles com quantidade | Loja | D T |
| [x] Ordenar (5 modos) e tipo | painel Filtros (Options ou o botão) | D T |
| [x] Agrupamento com opções | Detalhes; com várias opções, a lista ocupa o lugar da descrição | D T |
| [x] Tamanho dos ícones | Filtros e Ajustes; vale para capas de jogos, não para cartões de console | D |
| [x] Telas vazias | cada uma diz o que fazer | D |
| Novo: Favoritos | opções do jogo e Detalhes; `favoritos.txt` | D T |

### 8.3 Emuladores, Downloads, Ajustes e Comunidade (2.3, 2.4, 2.7, 2.8, 2.11)

| Função | Onde fica agora | Conferido |
|---|---|---|
| [x] Cartões dos consoles | grade de 4 colunas (3 em 4:3), com foto, jogos e "Falta a BIOS" | D T A |
| [x] Atualizar a biblioteca | Quadrado ou o botão Procurar jogos, e nas opções do console | D T |
| [x] Mostrar consoles sem jogos | opções do console e Ajustes | D T |
| [x] Próximo console e ordenar com L2/R2 dentro de um console | L2/R2 agora pulam letras; outro console pela fileira ou por Filtros | T |
| [x] Downloads | lista: Em andamento, Baixados e Histórico; o foco segue o item; X faz a ação principal, Triângulo mostra todas | D T |
| [x] 11 opções de Configurações | Ajustes, em grupos; nenhuma chave mudou | D T |
| [x] Perfil, conta, sincronizar, pendrive, listas, atualizações | Ajustes | D T A |
| [x] Controles, Wi-Fi, reiniciar/desligar (Bartop) | Ajustes, grupo Bartop | D T A |
| [x] Pastas e Sobre | Ajustes, Pastas e ajuda | D |
| [x] Comunidade (Bartop) | salas, conversa e, em 16:9, sobre a sala | D A |
| Novo: tema, jeito de ver, som do menu, Mudo, fundo animado, medir a fluidez | Ajustes | D T A |

### 8.4 Janelas e telas de espera (2.5, 2.9, 2.10, 2.12, 2.13, 2.15)

| Função | Onde fica agora | Conferido |
|---|---|---|
| [x] Avatar, QR, convite da conta, atualização | janelas iguais entre si; o avatar tem dicas próprias | D A |
| [x] Acesso remoto (começa em Recusar), energia (começa em Cancelar) | iguais | D T A |
| [x] Wi-Fi, senha e controles sem fio | iguais, com as mesmas teclas | D T A |
| [x] Teclados de busca e de mensagem | um desenho só; a mensagem continua sem acentos | D |
| [x] Primeira abertura (capas) e erro | tela própria; Bola pula | D |
| [x] "Abrindo a sua biblioteca…" | a abertura animada, que continua na tela até a biblioteca estar pronta | D A |
| [x] Lendo jogos, sincronizando, lista, capas novas, reabrindo, reiniciando, preparando o emulador | a mesma tela de espera, com nome e detalhe | D L |
| [x] Teclado do sistema do PS4 (link de lista) | Ajustes, Listas de ROMs | L A |
| [x] Desvincular com dois toques; baixar sem conta abre o convite; abrir app instalado; avisos da fila | iguais | L A |

### 8.5 Menu durante o jogo (parte 3)

| Função | Onde fica agora | Conferido |
|---|---|---|
| [x] L3+R3 ou touchpad, só controle 1 | igual | L A |
| [x] Os 14 itens e os submenus | painel à esquerda, com o jogo parado atrás | D L A |
| [x] Salvar e carregar em 9 espaços | com foto do espaço (`/data/lume-retro/previas`, fora da nuvem); estados antigos aparecem sem foto | D T A |
| [x] Efeito de imagem na hora | o jogo ao lado do painel muda | L A |
| [x] Reiniciar e Sair | agora perguntam antes | D A; Sair também T no Bartop |
| [x] Contador, aviso e download da rede | iguais, com letras maiores | D A |
