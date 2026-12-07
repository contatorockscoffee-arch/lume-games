# Bartop — relatório dos testes da noite (4 para 5 de dezembro de 2026)

Tudo foi feito no próprio Bartop (Pentium G2030, GT 440, 8 GB, SSD 120 GB), pela rede, com o Lume
aberto na TV. Os jogos usados são **homebrew e ROMs de teste livres** (feitos por fãs, de distribuição
liberada). As ROMs comerciais da Loja não foram baixadas, por direito autoral e pela regra de não mexer
no conteúdo dos catálogos.

## Atualização de 7 de dezembro — versão 1.0.0 instalada

O Bartop está com a **imagem definitiva, versão 1.0.0**, e não mais com o programa provisório dos testes.

### Atualizar por dentro do Lume

O Lume procura versão nova ao abrir e a cada 6 horas, baixa, confere a assinatura e mostra uma janela com "Instalar agora".
Depois de instalar, pede para reiniciar. Testado no próprio Bartop, com o pacote assinado pelo GitHub e sem publicar nada:

| Teste | Resultado |
|---|---|
| Janela "Versão 1.0.0 pronta para instalar" e depois "Reiniciar agora" | apareceram e funcionaram |
| Tempo do "Reiniciar agora" até o sistema novo responder | 47 segundos (ele liga duas vezes seguidas) |
| Jogos, saves, rede, som e acesso | iguais antes e depois |
| Versão estragada de propósito | tentou abrir, desistiu e **voltou sozinho para a anterior** em menos de 100 segundos, com aviso na tela |

Ainda não testado: **o download pela internet**, que só dá para testar com uma versão publicada (no teste, o arquivo já estava
no disco). A queda de luz no meio da troca só foi simulada no teste automático. Se uma versão nova nem começar a ligar (defeito
no núcleo do sistema), a volta automática não funciona e é preciso gravar a imagem de novo.

### Também mudou

- **Loja agrupada**: versões do mesmo jogo viram um card só, com as opções de download dentro.
- **"Para baixo" não funcionava na Loja** com o controle de PS3 ligado e parado: corrigido. Conferido com o teclado USB;
  falta conferir com o controle na mão.
- **Opção sem capa** usa a capa de outra opção do mesmo jogo (conferido só no teste automático).
- As capas do Bartop são as do pacote mais novo publicado.

### Conferência na versão 1.0.0

Um jogo ou programa livre de cada um dos **52 consoles** com jogos foi aberto dentro do Lume, um atrás do outro, com foto:
**o Lume não fechou nenhuma vez**.

- **43 funcionam** com pelo menos um programa livre, na velocidade certa.
- **6 precisam da BIOS original**: Mega CD, ColecoVision, Odyssey², PC Engine CD, PC-FX e Intellivision.
- **MSX2** fica com a tela preta com a BIOS livre, e o **Amiga** mostra a imagem embaralhada.
- **PS2** (experimental): só o cubo de demonstração foi aberto desta vez.
- No Nintendo 64 e no DS, o primeiro jogo da lista não funciona, como antes; o Tecto (N64) e o Runner (DS) rodam a 60 quadros/s.
- Temperatura máxima na medição: 47 °C no processador e 38 °C na placa de vídeo.

O torrent não foi testado de novo nesta versão. Os arquivos de teste de PS2 foram apagados. O cartão de memória de teste do PS1
("Cartao Teste") foi apagado do Bartop, mas voltou pela nuvem; não atrapalha.

As seções abaixo são das datas anteriores; onde houver diferença, vale a mais nova.

## Atualização de 6 de dezembro

Desta vez **cada console foi aberto dentro do próprio Lume**, com foto da tela e botões apertados pela rede. Isso
mostrou defeitos que a medição fora do Lume (seção 2) não via.

| O que foi achado | Situação |
|---|---|
| **O Bartop sumia da rede depois de reiniciar** e só voltava tirando da tomada | corrigido e testado: 9 de 9 reinícios com rede; se a placa sumir mesmo assim, ele reinicia sozinho e volta em cerca de 1 minuto |
| **Master System e Game Gear derrubavam o Lume** ao abrir (o Mega Drive usa o mesmo emulador) | corrigido; os três abrem a 60 quadros/s |
| **PlayStation 1 ficava no modo lento** depois de fechar o Lume com um jogo aberto | corrigido: de 10,3 para 0,6 ms por quadro |
| **Doom fechava o Lume** sozinho, parado alguns minutos na abertura | corrigido; horas de abertura simuladas no GitHub sem queda |
| **Nintendo 64 congelava a TV** | corrigido; o jogo de teste Tecto roda a 60 quadros/s |
| **Um console atrapalhava o outro** (o Atari 800 depois do 5200, o SuperGrafx depois do PC Engine) | corrigido: o emulador sai da memória ao trocar de jogo |
| **MSX com tela preta e Atari 5200 no modo errado** | corrigido; o MSX usa uma BIOS livre (C-BIOS) |
| **Quake e Lutro não abriam** | corrigido |
| **Borda do Nintendo 64 com chuvisco** (restos de outras imagens) | corrigido; comparado no Bartop com o emulador antigo e o novo |
| **ROM com link de torrent ficava tentando para sempre** na fila da Loja | agora baixa pelo torrent; link de tipo desconhecido mostra um aviso |
| **Torrent parava para sempre ao chegar a 96 MB** | corrigido; no Bartop, um arquivo livre de 758 MB parado em 12% continuou e terminou, idêntico ao original. O app do PS4 usa o mesmo código e precisa de uma versão nova para receber a correção |
| **Os jogos publicados no desktop não apareciam na Loja** (só os já baixados) | corrigido: a Loja mostra os publicados, separados por console; os baixados ficam em Emuladores |
| **Loja sem capas** | o Bartop baixa o pacote de capas sozinho, confere a cada 6 horas e procura a capa pelo nome do jogo. As capas guardadas no desktop do dono vêm antes; elas são copiadas do PC para o Bartop à mão (`/data/lume-retro/capas-dono.pak`) |
| **ROM em .7z não abria** | agora é extraída sozinha. Arquivo .rar não é aceito: aparece como falha, com o motivo |
| **A Loja pulava para outro console** quando um download terminava | corrigido |
| **Ampliação da imagem no processador** (uns 11 ms por quadro no N64) | agora é a **placa de vídeo**, em todos os emuladores: 0,2 a 1,3 ms |
| **Saturn pulava quadros na TV** | no mesmo jogo de teste, 60 de 60 na TV; jogos 3D pesados continuam sem teste |
| **Lista de jogos só mudava ao reabrir o Lume** | o Bartop confere a cada 5 minutos e reabre sozinho, parado há 1 minuto |
| **Queda sem explicação no registro** | agora o `/data/lume.log` mostra onde foi |

### O que há de novo

- **Vários jogadores** nos consoles e fliperamas que tinham. Com cada controle mexendo só no seu jogador, foi visto no
  Super Nintendo, no Saturn e no Mr.Boom (5 jogadores), e no Nintendo 64, no NES e no Jaguar (4). No NES, um jogo que o
  emulador não reconhece precisa do "Four Score" ligado no menu "Jogadores". No Mega Drive (5), o programa de teste
  reconhece o adaptador, mas não mostra os controles dele. No fliperama (MAME), no PS1 (8) e no PC Engine (5), só
  confirmei que o emulador lê os controles.
- **Memory card do PS1**: um jogo de teste gravou, e o "disco 2" leu e gravou no mesmo cartão.
- **Abertura original do console**, ligada de fábrica, com opção para desligar no menu do emulador. Vista no Jaguar e no
  Game Boy (com uma BIOS livre, só para o teste). PS1, GBA, Mega Drive, Master System e Game Gear precisam da BIOS
  original na pasta `bios` e não foram testados.
- **ROM baixada da Loja** vai para a pasta do console dela; um teste automático confere isso.

### PlayStation 2 (experimental)

O PS2 agora aparece no Lume, marcado como experimental. Usa o emulador Play!, que não precisa da BIOS original, e a
placa de vídeo. Os jogos (ISO, CHD, CSO) vão na pasta `roms/ps2`.

| Demonstração livre (kit ps2sdk) | Velocidade no Bartop | Dentro do Lume |
|---|---|---|
| Cubo colorido | 479% | 60 de 60 quadros/s na TV |
| Dezenas de cubos com textura | 439% | 60 de 60 quadros/s na TV |
| Bule (teapot) | para no meio, tela preta | o menu abre e o jogo fecha normalmente |
| Arquivo que não é um jogo | não abre | mostra um aviso na tela e fecha normalmente |

- São programas muito simples. **Nenhum jogo comercial foi testado**: muitos devem ficar lentos ou não abrir.
- Outras três demonstrações livres (feitas com o Tyra) param com erro no emulador, nos testes do GitHub.
- Reiniciar o jogo, sair e abrir outro foram testados. O emulador lê dois controles (conferido no GitHub).
- Não há "salvar estado" no PS2; o jogo salva no memory card dele. **Esse memory card fica só no Bartop, não vai para a
  nuvem**, e a gravação ainda não foi testada com um jogo.

### Continua em aberto

- **Loja**: só chegam ao Bartop os jogos publicados na Administração do desktop e de consoles que ele emula. Ficam de fora
  PSP, PS3, GameCube, Wii, Wii U, 3DS, Dreamcast, Xbox e Switch. A Loja foi testada com itens livres, não com a sua lista.
- **Precisam da BIOS original**: Mega CD, ColecoVision, Odyssey², PC Engine CD, PC-FX e Intellivision. O MSX2 fica preto
  com a BIOS livre.
- **Nintendo 64**: dos 5 jogos livres testados, só o Tecto funcionou. Os outros 4 usam a mesma biblioteca caseira
  (libdragon) e continuam sem abrir. Nenhum jogo comercial foi testado.
- **Amiga**: o programa de teste roda a 92 quadros/s seguindo o som, com a imagem embaralhada; a causa provável é a falta
  do Kickstart.
- **Nintendo DS**: o Runner funciona; o FlyingSaturn só mostra a tela branca, e não investiguei por quê.
- **Som e controles sem fio**: o emulador entrega o som, mas ninguém ouviu na TV ainda.
- **Rede**: falta testar desligar pelo menu e ligar no botão; só reinícios foram testados.

O texto abaixo é o da noite de 4 para 5 de dezembro; onde houver diferença, vale esta atualização.

## Resumo em 30 segundos

- O Bartop foi **atualizado sem apagar nada** (jogos, saves, rede, som e acesso continuaram) e o disco
  **cresceu de 1 GB para 110 GB** sozinho no reinício.
- **31 testes de emulador**: **26 rodam liso** de primeira. Os 5 que falharam foram investigados um por
  um: 4 eram só da ferramenta de medição (no Lume de verdade rodam) e 1 precisa da BIOS do console.
- A **temperatura** do processador ficou entre **34 °C** (parado) e **47 °C** (emulando sem parar), e a
  placa de vídeo em **38 °C**. Não há risco de esquentar.
- Achei e **corrigi 5 problemas** no Lume do Bartop (cada um com teste automático, que falha antes e
  passa depois). Detalhes abaixo.
- Ficaram **2 pontos em aberto**: o Amiga roda rápido demais e o Saturn fica no limite.

## 1. Atualização do sistema e disco

| O quê | Antes | Depois |
|---|---|---|
| Sistema | imagem antiga | imagem nova do GitHub (commit 4b7d43e), aplicada por cima |
| Espaço livre | 665 MB (partição de 1 GB) | **103 GB** (partição de 111,8 GB) |
| Jogos, saves, conta, IP fixo, SSH, som | — | **todos mantidos** |
| Sensor de temperatura do processador | não existia | **funciona** (coretemp) |

Como foi: o `lume-atualizar-sistema` copia o sistema novo por cima e pula `/data`, a rede, o som e o
acesso. No reinício o `S05lume-disco` aumentou a partição até o fim do SSD, reiniciou de novo e cresceu
o sistema de arquivos. Levou menos de 1 minuto.

### Segunda atualização (de madrugada, com as 5 correções)

A imagem nova com as correções (commit 0d2e878) foi gerada no GitHub, baixada, conferida (sha256) e
aplicada no Bartop às 4h25 sem erro ("Pronto. Reinicie"). **Depois do reinício o Bartop não voltou para
a rede** (nem no IP 192.168.2.15, nem em outro). A imagem nova só mudou o programa do Lume, nada de rede
ou de inicialização, então suspeito de algo no boot (verificação de disco ou o BIOS da placa-mãe).
**Precisa olhar a TV do Bartop**: ver em que tela parou e, se estiver travado, desligar e ligar.

## 2. Desempenho de cada emulador

**Como ler:** "velocidade" é quantas vezes mais rápido que o console de verdade o Bartop consegue
emular (100% = exatamente a velocidade certa; abaixo de 100% o jogo fica lento). Medido com o
`lume-medir`, sem tela, 20 segundos por emulador, com o Lume fechado.

> Atenção: as ROMs de teste são leves (menus, demos). Jogos comerciais pesados exigem mais. O número
> que importa é a **folga**: quanto mais acima de 100%, mais sobra para jogos pesados.

| Console | Emulador | Velocidade | Pior quadro | Resultado |
|---|---|---|---|---|
| NES | FCEUmm | 4322% | 1,3 ms | liso |
| Super Nintendo | Snes9x 2010 | 2522% / 2574% (2 jogos) | 1,9 ms | liso |
| Game Boy | Gambatte | 11758% | 0,8 ms | liso |
| Game Boy Advance | mGBA | 30328% | 1,1 ms | liso |
| Mega Drive | Genesis Plus GX | 2598% | 1,8 ms | liso |
| Master System | Genesis Plus GX | 8904% | 0,3 ms | liso |
| Game Gear | Genesis Plus GX | 10990% | 0,9 ms | liso |
| Mega Drive | PicoDrive | 5243% | 2,1 ms | liso |
| 32X | PicoDrive | 4737% | 0,6 ms | liso |
| PlayStation 1 | PCSX ReARMed | 4097% | 2,4 ms | liso |
| PC Engine | Mednafen SuperGrafx | 1795% | 2,2 ms | liso |
| WonderSwan Color | Mednafen WonderSwan | 9847% | 1,7 ms | liso |
| Neo Geo Pocket | Mednafen NGP | 1608% | 1,4 ms | liso |
| Virtual Boy | Mednafen VB | 1696% | 3,1 ms | liso |
| Atari 2600 | Stella 2014 | 4945% | 2,2 ms | liso |
| Atari Lynx | Handy | 3197% | 2,0 ms | liso |
| MSX | fMSX | 20251% | 1,6 ms | liso |
| Vectrex | vecx | 2097% | 2,4 ms | liso |
| Pokémon Mini | PokeMini | 5214% | 0,5 ms | liso |
| ZX Spectrum | Fuse | 10298% | 1,1 ms | liso |
| Nintendo DS | DeSmuME 2015 | 334% / 345% (2 jogos) | 6,7 ms | liso |
| **Saturn** | Yabause | **116%** | **23,6 ms** | **no limite** (ver seção 4) |
| Jaguar | Virtual Jaguar | 155% | 13,1 ms | liso, pouca folga |
| Mr.Boom | Mr.Boom | 7903% | 4,8 ms | liso |
| ColecoVision | Gearcoleco | — | — | **precisa da BIOS** (ver seção 3) |
| Amstrad CPC | Caprice32 | (caiu na medição) | — | **no Lume roda liso** |
| Commodore 64 | VICE x64sc | (caiu na medição) | — | **no Lume roda liso** |
| Amiga | PUAE | (faltou biblioteca na medição) | — | **no Lume abre, mas rápido demais** |
| Doom (Freedoom) | PrBoom | (caiu na medição) | — | **no Lume roda liso** |
| Nintendo 64 | — | — | — | ainda sem emulador no Bartop |

### Teste no Lume de verdade (com tela, som e controle)

Os mais pesados e os que falharam na medição foram abertos no próprio Lume, pela rede:

| Console (jogo livre) | Quadros por segundo | Tempo de emulação por quadro | Situação |
|---|---|---|---|
| PlayStation 1 (240p Test Suite) | 60 de 60 | 2,6 ms de 16,7 ms | perfeito |
| Doom (Freedoom) | 60 de 60 | 1,7 ms de 16,7 ms | perfeito |
| Amstrad CPC (Wrath of the McPC) | 50 de 50 | 1,8 ms de 20 ms | perfeito |
| Commodore 64 (Monster Attack) | 50 de 50 | 8,4 ms de 20 ms | perfeito, carrega o disquete |
| Saturn (Sweeper Squad) | 60 do jogo, **43 a 57 na TV** | 10,7 ms de 16,7 ms | **pula quadros** |
| Amiga (Zoetrope) | **92** (deveria ser 50) | 6,3 ms de 20 ms | **rápido demais** |
| ColecoVision (suite de teste) | — | — | não abre sem a BIOS |

### Temperatura

| Situação | Processador (por núcleo) | Placa de vídeo |
|---|---|---|
| Parado, logo depois de ligar | 34 °C / 30 °C | 38 °C |
| Emulando sem parar por uns 13 minutos | 40 a 47 °C | 38 °C |
| Fim da rodada | 44 °C | 38 °C |

Limites informados pelos próprios sensores: processador **85 °C** (alto) e **105 °C** (crítico); placa
de vídeo 95 °C e 105 °C. No pior momento sobraram cerca de **38 °C de folga** até o limite alto.

## 3. Problemas achados e corrigidos

Cada correção foi para o PR #12 com um teste automático que **falha no código antigo e passa no novo**
(rodado no GitHub, com dados inventados).

1. **Loja de ROMs abria "vazia"**: ao ligar, o primeiro console (o que tem mais jogos) ficava marcado
   mas mostrava "Nada encontrado" até trocar de console e voltar. Agora os jogos dele aparecem direto.
   (A primeira tentativa de correção ficou incompleta; o teste pegou e a segunda versão resolveu.)
2. **Dois Lumes abertos ao mesmo tempo**: quando o sistema mandava o Lume fechar (atualização,
   manutenção), ele ignorava o pedido; o sistema então abria outro Lume e os dois brigavam pela tela.
   Agora o Lume fecha de verdade (e, se estiver num jogo, sai gravando o save).
3. **Mensagem de BIOS**: um jogo que precisa de BIOS mostrava só "o emulador não conseguiu abrir este
   arquivo". Agora diz: *"Falta a BIOS deste console para o emulador (...): coloque o arquivo na pasta
   bios (/data/lume/bios)"*. Visto com o ColecoVision. A BIOS é do fabricante e não pode vir com o Lume.
4. **Foto da tela pela rede** (ferramenta de teste `lume-botao foto`): não funcionava com a tela parada
   (ex.: Configurações). Corrigido.
5. **Ferramenta de medição** (`lume-medir`): não passava as opções padrão aos emuladores e não carregava
   a biblioteca de matemática; por isso CPC, C64, Doom e Amiga "caíam" só nela. Agora faz igual ao Lume.

## 4. O que ficou em aberto (próximos passos)

- **Amiga mostrando 92 quadros/s em vez de 50**: o Lume segue o ritmo pelo som, e a fila de som ficou
  cheia na medida certa (cerca de 48 mil amostras por segundo). Isso indica que **o tempo do Amiga
  provavelmente está certo** e que o emulador (PUAE) devolve a tela em pedaços menores, mais vezes por
  segundo (cerca de 480 amostras de som por vez, em vez de 882). Ou seja, pode ser só o contador, e não o
  jogo acelerado. Falta confirmar medindo com a ferramenta nova no Bartop. A tela do jogo de teste também saiu embaralhada porque o
  Amiga está usando o sistema livre (AROS) no lugar do Kickstart original, que não pode vir com o Lume.
- **Saturn no limite**: um jogo 2D simples já usa 2/3 do tempo de cada quadro e a TV perde de 6 a 33
  quadros a cada 2 segundos. Jogos 3D comerciais devem ficar lentos neste processador. Dá para tentar
  aliviar a escala da imagem (gasta de 4 a 7 ms por quadro), mas o Saturn vai continuar sendo o limite
  do Bartop.
- **Nintendo 64, PSP e Dreamcast** ainda não têm emulador no Bartop (precisam da placa de vídeo via
  OpenGL, que o Lume ainda não usa).
- Ainda não testados com alguém na frente: **som (P2 e HDMI)** e **controles sem fio** (PS3/Bluetooth).

## 5. Ferramentas novas no Bartop (para testes futuros)

| Ferramenta | Para quê |
|---|---|
| `lume-atualizar-sistema ARQUIVO.tar.xz` | atualiza o sistema sem apagar jogos, saves, rede, som e acesso |
| `lume-crescer-disco` | (automático no boot) usa o SSD inteiro |
| `/app0/lume-medir CORE ROM segundos` | mede quadros/s, pior quadro e temperatura de um emulador |
| `lume-botao cruz` / `lume-botao direita 4` / `lume-botao foto` | aperta botões e fotografa a tela pela rede |
| `/data/testes/medir-tudo.sh` | mede todos os emuladores de uma vez e grava em `/data/testes/` |
