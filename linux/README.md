# Lume Bartop (Linux)

> Para montar, testar e publicar hoje, siga o [GUIA.md](../GUIA.md). Este arquivo traz os detalhes do equipamento e do sistema; a parte
> do mini PC e a "Etapa 1" são o histórico de como começou.

Linux mínimo para rodar o Lume direto no mini PC (placa ASRock AD525PV3: Atom D525, 4 GB de RAM, vídeo Intel GMA 3150, só VGA),
sem sistema por baixo e usado só com controle. Montado com o [Buildroot](https://buildroot.org) e gerado pelo GitHub Actions,
como o resto do Lume.

## Equipamento

| | Mini PC (reserva) | Bartop (medido pelo `lume-diag-report` em 04/12/2026) |
|---|---|---|
| Processador | Atom D525, 1,8 GHz, 2 núcleos | **Intel Pentium G2030**, 3,0 GHz, 2 núcleos (Ivy Bridge): SSE4.1/4.2, **sem AVX** |
| Memória | 4 GB DDR3 | **8 GB** |
| Placa-mãe | ASRock AD525PV3 | chipset Intel H61; vídeo Intel HD do processador desligado (a placa usa a GeForce) |
| Vídeo | Intel GMA 3150 na placa, só VGA | **GeForce GT 440** (GF108, Fermi, 512 MB), driver `nouveau` funcionando; saídas HDMI, DVI e DisplayPort |
| Som | — | Intel HDA com codec VIA: **saída P2 funcionando** (vinha muda); HDMI da GeForce também detectado |
| Rede | — | Realtek RTL8105e, 100 Mbps, funcionando |
| Disco | SSD de 240 GB (e um segundo disco, a definir) | SSD de 120 GB (`P4-120`, já particionado: não mexer sem combinar) |

**Decisão (03/12/2026, corrigida em 04/12): o Lume Bartop roda no PC Pentium G2030 + GT 440** (o README dizia Core 2 Duo; o relatório mostrou outro processador, mais novo e mais rápido). O mini PC Atom fica como reserva.

**Compilar para ele:** `-march=x86-64-v2 -mtune=ivybridge`. **Nunca `-march=ivybridge`**: liga AVX, que o Pentium não tem, e o programa trava com "instrução ilegal".

### Consoles que dá para colocar (a medir no PC)

Estimativa para o G2030 + GT 440; cada linha só vale depois de medida no PC (velocidade cheia, som sem falha).

| Situação esperada | Consoles (core libretro) |
|---|---|
| Rodam com folga | Atari 2600/7800/Lynx, NES, SNES, Master System/Mega Drive/Game Gear/Sega CD/32X (`genesis_plus_gx`, `picodrive`), PC Engine/CD (`mednafen_pce_fast`), Game Boy/Color/Advance (`gambatte`, `mgba`), Neo Geo Pocket, WonderSwan, Virtual Boy, MSX, ColecoVision, arcade (`fbneo`, `mame2003_plus`), **PS1** (`pcsx_rearmed`) |
| Devem rodar, conferir jogo a jogo | **Nintendo 64** (`mupen64plus_next`, vídeo GLideN64 em OpenGL), Nintendo DS (`melonds`), 3DO (`opera`), **PSP** (`ppsspp`), Dreamcast (`flycast`) |
| Provavelmente lentos | Saturn (`mednafen_saturn` pede CPU forte), GameCube/Wii (`dolphin`), **PS2** (`pcsx2`): poucos jogos leves, se tanto |
| Fora | PS3, Switch e consoles mais novos |

N64, PSP e Dreamcast dependem da placa de vídeo. Com o `nouveau` a GT 440 fica presa no clock mais baixo (o `nouveau` não sobe o clock das Fermi) e não tem Vulkan;
para tirar o máximo dela a opção é o driver da NVIDIA da série 390 (o último que aceita Fermi), que pede servidor X e ajuste para o kernel 6.1. Fica como experimento: medir N64/PSP com os dois drivers e ficar com o melhor.

### Tela e som são configuráveis

- **Tela:** a interface do Lume em Linux tem que se ajustar a qualquer resolução e formato. 800x600 em 4:3 (projetor), 1360x768 ou 1920x1080 em 16:9 (TV LG no HDMI, que é o que está ligado agora) e outras.
  A tela de **Configurações** do Lume escolhe a resolução, e os jogos 4:3 ganham faixas laterais em tela 16:9, sem esticar (ou esticar, se o usuário escolher).
- **Som:** padrão na **saída P2** (receiver), com o HDMI como opção. Na imagem isso já é o comando `lume-audio p2` / `lume-audio hdmi` (a escolha fica em `/etc/lume-audio` e volta a cada boot);
  as Configurações do Lume vão chamar esse mesmo comando.

**Tela principal: projetor Dell 1210S, SVGA 800x600, 4:3** (só VGA, S-Video e composto). Hoje o PC está ligado por HDMI numa TV LG (1360x768); a interface tem que funcionar nas duas (ver "Tela e som são configuráveis").

- O mini PC liga **direto na VGA do projetor**. A GT 440 não tem saída VGA própria: a **DVI-I** dela leva sinal analógico, então um adaptador passivo DVI-I→VGA liga no projetor sem conversor ativo.
- O som não passa pelo vídeo: sai da **saída P2 (verde) da placa-mãe** para o **receiver**, com cabo P2→RCA ou P2→P2 conforme a entrada dele. A placa vinha muda; o `lume-audio` liga o volume no boot.
  Teste: `speaker-test -c 2 -t sine -l 1`. Se não sair som, ver `lume-audio status`, `aplay -l` e `amixer scontents`.
- No projetor a resolução é **800x600**, bem menor que o 1080p do app do PS4: fontes grandes e nada que dependa de tela larga. Jogos 4:3 preenchem a tela sem faixas.

## Etapa 1 — imagem de diagnóstico (esta pasta)

Ainda não tem o Lume. Serve para descobrir, no hardware de verdade, o que funciona (vídeo, rede, disco, áudio, controles)
antes de portar o app do PS4 para Linux. Traz kernel, rede, SSH só com chave e ferramentas de medição.

**Gerar:** GitHub > Actions > **Linux - gerar imagem de diagnóstico** > *Run workflow*. Também roda sozinho em PR que mexe em `linux/`.
A primeira execução leva mais de uma hora (compila toolchain e kernel). O resultado sai em **Artifacts**: `lume-diag.img.xz`
e o hash `.sha256`. Nada é publicado.

**Gravar no pendrive:** [Balena Etcher](https://etcher.balena.io/) aceita o `.img.xz` direto. Pendrive de 1 GB ou mais.

**Ligar:** cabo de rede no roteador, VGA na TV/monitor, boot pelo pendrive. A tela 1 mostra o IP do mini PC.
Login de emergência no teclado: Alt+F3, usuário `root`.

**Ver e controlar o Bartop pelo computador (1.1.0):** no Lume do computador, botão **Conectar Bartop**. Na primeira vez a TV mostra
um código e a pessoa confirma ali. Só funciona na rede de casa; liga e desliga em Configurações › Acesso remoto. Código:
`app/compat/lume_remoto.cpp` (o protocolo está descrito no começo) e `desktop/bartop.js`; teste dos dois juntos: `tests/remoto/interop.js`.

**Acesso remoto para manutenção (SSH):**

```
ssh -i <chave-privada> root@<IP da tela>
lume-diag-report
```

- Só entra com chave. **A imagem normal (a que é publicada) não traz chave nenhuma.** Para ter acesso no seu Bartop,
  ponha a sua chave pública em `/data/lume-ssh/authorized_keys` (sobrevive às atualizações). Pelo teclado do Bartop:
  Alt+F3, usuário `root`. Quem já tem acesso por uma imagem antiga faz, **antes de atualizar**:
  `mkdir -p /data/lume-ssh && cp /root/.ssh/authorized_keys /data/lume-ssh/`
- Na atualização, a chave de manutenção que vinha nas imagens antigas é retirada (`etc/init.d/S45lume-ssh`).
- Só para diagnóstico: Run workflow com **diagnostico_ssh** marcado gera uma imagem com a chave de
  `buildroot/diag/`; o **Bartop - publicar** recusa essa imagem. A privada **nunca** vai para o repositório.
- A chave do SSH não tem nada a ver com a `LUME_SIGNING_KEY` (assinatura das atualizações), que não é tocada.
- O dropbear gera as chaves do servidor a cada boot, então o SSH avisa que a identidade mudou: use `-o UserKnownHostsFile=/dev/null`.
- Esta imagem é só para a bancada: SSH como root fica na rede local e some quando o Lume entrar.

## Retomar em outro computador

Tudo o que importa está neste repositório, no `main`. Para continuar de outra máquina:

1. `git clone https://github.com/contatorockscoffee-arch/lume-games.git`.
2. Baixe a imagem em GitHub > Actions > **Linux - gerar imagem de diagnóstico** > execução mais recente > **Artifacts** (`lume-diag-imagem`, vale 14 dias; precisa estar logado no GitHub).
3. **A chave privada tem que estar no computador de onde se conecta.** Ela foi criada no PC original (`%USERPROFILE%\.ssh\lume_diag`) e não está no GitHub.
   Copie esse arquivo por pendrive para `%USERPROFILE%\.ssh\lume_diag` do outro computador (não envie por e-mail nem nuvem).
   Sem ela, é preciso gerar outro par (`ssh-keygen -t ed25519 -f lume_diag -C lume-diag`), trocar `buildroot/diag/root/.ssh/authorized_keys` pela nova pública e gerar a imagem de novo com **diagnostico_ssh** marcado (mais de uma hora).
4. **O computador que conecta tem que estar na mesma rede do mini PC** (o mesmo roteador, por cabo ou Wi-Fi). O IP da tela é de rede local e não é alcançável de fora.
   Se o roteador isola os aparelhos entre si (rede de convidados), o SSH não chega. Fora da mesma rede só com uma VPN (por exemplo Tailscale), que não está configurada.
5. Conectar (PowerShell):
   ```
   ssh -i $env:USERPROFILE\.ssh\lume_diag -o UserKnownHostsFile=NUL -o StrictHostKeyChecking=no root@<IP da tela>
   ```
6. Rodar `lume-diag-report` e guardar a saída: ela decide as próximas etapas.

Regras do repositório (`CLAUDE.md`): mudança por PR, nada publicado fora dos workflows, não mexer na `LUME_SIGNING_KEY` nem em `catalogs/`.

## Como a imagem é montada

| Arquivo | Para quê |
|---|---|
| `buildroot/prepare-defconfig.sh` | parte da defconfig oficial `pc_x86_64_bios_defconfig` e aplica o que é nosso (sem chave repetida) |
| `buildroot/linux.fragment` | kernel: console na tela depois do i915, controles (Xbox/PS3/PS4), Bluetooth, SATA, FAT/exFAT |
| `buildroot/genimage.cfg`, `buildroot/grub.cfg` | disco com BIOS (a placa não tem UEFI); a raiz é achada por `PARTUUID`, não por `/dev/sda`, para o boot funcionar com o SSD ligado |
| `buildroot/overlay/` | arquivos copiados para dentro do sistema: SSH, painel com o IP na tela 1, `lume-diag-report`, saída de som (`lume-audio`, `S30lume-audio`) |
| `buildroot/post-build.sh` | menu de boot e permissões |
| `tests/test-linux-config.sh` | testa a montagem da configuração sem rede, com dados inventados; roda no workflow |

Buildroot fixado na tag `2025.02`. O Buildroot oficial não tem os cores libretro: eles entram como pacotes nossos. **Não usamos RetroArch**: o próprio Lume carrega os cores (`ps4/SDL2/lume_retro.cpp`), como no PS4.

## Lume no Linux (`linux/app`, em andamento)

O app é o **mesmo código do PS4** (`ps4/SDL2`), sem cópia. A pasta `linux/app/compat` traz cabeçalhos com os nomes do PS4 (`<orbis/Pad.h>` etc.)
e `orbis_linux.cpp`, que faz cada função do PS4 com o equivalente no Linux:

| No PS4 | No Linux |
|---|---|
| `scePad` (controle) | SDL GameController, até 4 controles; teclado no jogador 1 (setas, Enter = ✕, Esc = ○, A = □, S = △, Q/W = L1/R1, 1/2 = L2/R2, Tab = Options) |
| `sceAudioOut` (som) | ALSA no dispositivo `default`, que o `lume-audio` aponta para a P2 ou o HDMI |
| `sceHttp` (downloads) | libcurl, lido aos pedaços como no PS4 (Range e `.part` continuam valendo) |
| cores `.prx` | bibliotecas `.so` dos cores, abertas com `dlopen` (o mesmo caminho `/app0/sce_module/lume_<core>.prx`) |
| tela 1920x1080 | o Lume desenha em 1080p e a imagem é ajustada a qualquer tela, sem esticar (`lume_linux_tela.h`) |
| instalar PKG, teclado do sistema, abrir outro app | não existem no Linux: devolvem erro e o Lume avisa |

O código do PS4 só ganhou `#ifdef LUME_LINUX` na tela (`main.cpp` e `lume_retro.cpp`); no PS4 nada muda.
As pastas são as do PS4: o app fica em `/app0` (`lume`, `assets/`, `sce_module/`) e os dados em `/data`.

**Compilar:** GitHub > Actions > **Linux - compilar o Lume** (roda sozinho em PR que mexe em `linux/app` ou `ps4/SDL2`). Ele confere que não há
instrução AVX e abre o Lume sem rede numa tela virtual em 800x600, 1360x768 e 1920x1080; as fotos ficam em **Artifacts** (`lume-linux-telas`).

**Na imagem:** o Buildroot compila o Lume e os cores pelo `linux/buildroot/external` (pacotes `lume`, `lume-core-pcsx-rearmed` para PS1 e
`lume-core-snes9x2010` para SNES; cada core vira `/app0/sce_module/lume_<core>.prx`). O sistema todo é `x86-64-v2` (sem AVX), com glibc,
Mesa (nouveau) e SDL2 desenhando direto na tela (KMS/DRM). O mini PC Atom (sem SSE4) não roda mais esta imagem.
No boot, a tela 1 mostra o IP por 10 segundos e o `S95lume` abre o Lume (e reabre se ele fechar); log em `/data/lume.log`.
Para manutenção sem o Lume na tela: `touch /data/lume-desligado` e `/etc/init.d/S95lume stop`.

**Wi-Fi:** Configurações > Wi-Fi mostra as redes em volta, pede a senha com o controle e o Bartop conecta sozinho ao ligar (também abre com Triângulo na janela
da conta, para quem ainda não tem internet). Quem trabalha é o `/usr/bin/lume-wifi`, em cima do connman; a senha fica em `/var/lib/connman`, que as atualizações não apagam.
O `wpa_supplicant` precisa do EAP mesmo em rede comum: sem ele o connman não usa a placa ("Not supported").

**Reiniciar ou desligar:** última linha de Configurações, com confirmação.

**Tela 4:3:** com 800x600, 1024x768 ou 1280x1024 o Lume desenha em 1440x1080 (menu próprio, sem faixas e com a letra 1/3 maior); nas outras, em 1920x1080.

**Controles sem fio:** placa PCIe EDUP com **Realtek RTL8822BE** (Wi-Fi `10ec:b822`; Bluetooth pelo USB interno da placa-mãe, `0bda:b023`:
o cabinho tem que estar ligado). A imagem traz o firmware (`rtw88`, `rtl_bt`), o BlueZ e um agente (`S41lume-bluetooth`) que aceita sozinho.
- **PS3 (DualShock 3):** plugue no USB uma vez e aperte PS (o sistema grava o endereço do PC no controle); depois ele conecta sem fio sozinho.
  Pelo cabo funciona sempre (driver `hid-sony`). Alguns paralelos (SHANWAN, GASIA) só funcionam pelo cabo.
- **PS4, PS5, 8BitDo, Xbox:** Configurações > Controles sem fio, com o controle em modo de pareamento (ou `lume-parear-controle` pelo SSH).
  Depois basta apertar PS. O controle que foi usado em outro aparelho é pareado de novo do mesmo jeito.

**Instalar no SSD (apaga o disco inteiro):** com o PC ligado pelo pendrive, pelo SSH:

```
lume-instalar-ssd /dev/sda --apagar-tudo
```

Ele recusa o disco de onde o sistema está rodando, particiona o SSD (uma partição ext4), copia o sistema com os dados de `/data`, instala o GRUB
e dá ao SSD uma assinatura própria. Depois: desligar, tirar o pendrive e ligar.

## Modo TV (Spotify, streaming e espelhamento)

Aba **TV** no menu e a opção **Ajustes > Modo TV > Spotify no Bartop**. Tudo fica parado até ser usado: desligado não gasta memória.

- **Spotify completo (1.2.6):** o site oficial (open.spotify.com) num Google Chrome **sem janela** (`--headless=new`, usuário `tv`,
  perfil em `/data/lume-tv/perfil-spotify`), controlado pelo DevTools em 127.0.0.1:9333 (`linux/app/compat/lume_web.cpp`). Login, busca
  e listas no próprio Bartop, sem celular. O Lume sobe o Chrome na abertura se a opção estiver ligada; ele continua aberto quando o
  Lume reabre (a música não para). Usa o mesmo Chrome do cartão **Navegador**. O som sai misturado ao do jogo (dmix no `lume-audio`).
  **OPTIONS + SHARE** (Start + Select) abrem e escondem o painel à direita, por cima, no menu e no jogo (`lume_spotify.h`,
  `lume_draw_spotify`). No jogo, com o painel aberto, o jogo fica em espera (o emulador não roda) e volta de onde estava.
  Controle: analógico esquerdo/direcional = ponteiro, X clica, analógico direito rola, Bola volta, Quadrado toca/pausa, L1/R1 música,
  Triângulo teclado, R3 amplia (página deitada 1600x900) e volta ao painel. O `spotifyd` da 1.2.4 não sobe mais (`S60lume-tv`).
- **Netflix, Disney+, Prime Video, Max, YouTube:** o Lume fecha, o `lume-tv` abre o Chrome em quiosque (cage, usuário `tv` sem root,
  perfil em `/data/lume-tv`) e o Lume volta quando o navegador fecha. O Chrome não vai na imagem: o cartão **Navegador** baixa o
  pacote oficial do Google no aparelho (`lume-tv navegador instalar`). As senhas a pessoa digita no próprio serviço.
  O controle vira mouse (analógico esquerdo, R2 acelera, X clica; mapa em `linux/tools/lume_tv_mapa.h`); **PS** ou **Select + Start** fecha.
- **iPhone:** AirPlay pelo UxPlay (o avahi só sobe nessa hora). **Android:** scrcpy pelo cabo USB (depuração USB ligada); "Android sem
  fio" usa o adb pela rede depois de uma primeira vez pelo cabo.
- **Miracast:** não entra. O iPhone não tem, e no Linux o receptor depende de Wi-Fi Direct, que a placa e os programas livres não
  fazem de forma confiável.
- **Testes** (dados inventados, no `linux-app.yml`): botões, ponteiro e teclado do painel com um Chrome de mentira (`linux/tests/spotify`),
  o Chrome do runner sem janela com uma página inventada (`linux/tests/web`, job `web`: quadros, clique, texto, Widevine e som), mapa
  do controle (`linux/tests/tv`) e o Lume de verdade (`linux/tests/app/roteiro.sh`): painel no menu e no jogo, R3, jogo em espera e de volta.
- **Testado no aparelho (10/12/2026):** login no Spotify e o painel no menu e no jogo. **Sem teste no aparelho:** Chrome na GT 440 com nouveau
  (o vídeo deve ser decodificado pelo processador; Netflix e Disney+ podem limitar a qualidade no Linux),
  UxPlay disputando a tela, scrcpy e adb com celulares reais, e o controle virando mouse.

## Atualizar o Bartop

O Lume procura a versão nova ao abrir e a cada 6 horas (`/release/bartop` no servidor), baixa, confere a assinatura e pergunta
se pode instalar. Instalar só prepara o sistema novo numa pasta separada; a troca acontece ao reiniciar, de uma vez. Se o Lume
novo não ficar aberto, o Bartop volta sozinho para o anterior (só não cobre um kernel que nem chega a ligar).

Para publicar:

1. Suba a versão em `linux/VERSAO`. O workflow **Linux - gerar imagem de diagnóstico** gera a imagem.
2. Teste essa imagem no Bartop.
3. Rode **Bartop - publicar** com o número da execução da imagem. Ele não compila: assina e publica exatamente o arquivo testado.
