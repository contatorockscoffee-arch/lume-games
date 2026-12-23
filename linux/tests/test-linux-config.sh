#!/bin/sh
# Testa a montagem da configuração do Lume Linux sem baixar o Buildroot (usa uma base inventada).
# Uso: sh linux/tests/test-linux-config.sh   (de qualquer pasta)
set -u

REPO=$(cd "$(dirname "$0")/../.." && pwd)
LX="$REPO/linux/buildroot"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FALHAS=0

falha() { echo "FALHOU: $*"; FALHAS=$((FALHAS + 1)); }
ok() { echo "ok: $*"; }

# --- base inventada, no formato da defconfig do Buildroot (com chaves que o script precisa trocar) ---
mkdir -p "$T/br/configs"
cat > "$T/br/configs/pc_x86_64_bios_defconfig" <<'EOF'
BR2_x86_64=y
BR2_TARGET_GENERIC_GETTY_PORT="tty1"
BR2_ROOTFS_POST_BUILD_SCRIPT="board/pc/post-build.sh"
BR2_ROOTFS_POST_SCRIPT_ARGS="-c board/pc/genimage-bios.cfg"
BR2_LINUX_KERNEL=y
BR2_PACKAGE_LINUX_FIRMWARE=y
BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_3160=y
BR2_PACKAGE_LINUX_FIRMWARE_RTL_8169=y
BR2_TARGET_ROOTFS_EXT2_SIZE="120M"
# BR2_PACKAGE_DROPBEAR is not set
EOF

OUT="$T/defconfig"
sh "$LX/prepare-defconfig.sh" "$T/br" "$REPO" "$OUT" || { falha "prepare-defconfig.sh terminou com erro"; exit 1; }

# --- nenhuma chave repetida ---
REP=$(grep -E '^BR2_[A-Za-z0-9_]+=' "$OUT" | cut -d= -f1 | sort | uniq -d)
[ -z "$REP" ] && ok "nenhuma chave repetida" || falha "chaves repetidas: $REP"

tem() { grep -qxF "$1" "$OUT"; }
nao_tem() { ! grep -qE "$1" "$OUT"; }

tem 'BR2_TARGET_GENERIC_GETTY_PORT="tty3"' && ok "login de emergencia na tela 3" || falha "getty deveria ser tty3"
tem 'BR2_TARGET_ROOTFS_EXT2_SIZE="2304M"' && ok "raiz de 2,25G (Lume, cores, capas e /data)" || falha "tamanho da raiz deveria ser 2304M"
tem 'BR2_PACKAGE_ALSA_UTILS_SPEAKER_TEST=y' && ok "speaker-test ligado (teste de som)" || falha "speaker-test deveria estar ligado"
tem 'BR2_PACKAGE_DROPBEAR=y' && ok "dropbear ligado (trocou o 'is not set')" || falha "dropbear deveria estar ligado"
nao_tem '^# BR2_PACKAGE_DROPBEAR is not set' && ok "sem linha 'is not set' do dropbear" || falha "sobrou 'is not set' do dropbear"
nao_tem 'IWLWIFI' && ok "firmware de Wi-Fi removido" || falha "firmware de Wi-Fi deveria sair"
tem 'BR2_PACKAGE_LINUX_FIRMWARE_RTL_8169=y' && ok "firmware da placa de rede mantido" || falha "firmware RTL_8169 deveria ficar"
tem "BR2_ROOTFS_OVERLAY=\"$LX/overlay\"" && ok "overlay apontando para o repositorio" || falha "overlay"
tem "BR2_ROOTFS_POST_BUILD_SCRIPT=\"$LX/post-build.sh\"" && ok "post-build do repositorio" || falha "post-build"
tem "BR2_ROOTFS_POST_SCRIPT_ARGS=\"-c $LX/genimage.cfg\"" && ok "genimage do repositorio" || falha "genimage"
tem "BR2_LINUX_KERNEL_CONFIG_FRAGMENT_FILES=\"$LX/linux.fragment\"" && ok "fragmento do kernel" || falha "fragmento do kernel"

# --- Lume na imagem: app, cores, vídeo, processador sem AVX, instalador do SSD ---
for k in BR2_x86_x86_64_v2 BR2_TOOLCHAIN_BUILDROOT_GLIBC BR2_TOOLCHAIN_BUILDROOT_CXX \
         BR2_PACKAGE_LUME BR2_PACKAGE_LUME_CORE_PCSX_REARMED BR2_PACKAGE_LUME_CORE_SNES9X2010 \
         BR2_PACKAGE_SDL2_KMSDRM BR2_PACKAGE_MESA3D_GALLIUM_DRIVER_NOUVEAU BR2_PACKAGE_MESA3D_GBM \
         BR2_PACKAGE_LIBCURL_OPENSSL BR2_PACKAGE_CA_CERTIFICATES BR2_PACKAGE_UTIL_LINUX_BINARIES BR2_PACKAGE_E2FSPROGS; do
    tem "$k=y" && ok "$k" || falha "defconfig sem $k=y"
done
nao_tem '^BR2_x86_(ivybridge|sandybridge|corei7_avx|core_avx2|x86_64_v3)=y' && ok "processador sem AVX" || falha "alvo com AVX (o Pentium G2030 não tem)"
EXT="$LX/external"
for f in external.desc external.mk Config.in package/lume/lume.mk package/lume-core-pcsx-rearmed/lume-core-pcsx-rearmed.mk package/lume-core-snes9x2010/lume-core-snes9x2010.mk; do
    [ -f "$EXT/$f" ] && ok "external: $f" || falha "falta linux/buildroot/external/$f"
done
grep -q '^name: LUME$' "$EXT/external.desc" && ok "external se chama LUME (BR2_EXTERNAL_LUME_PATH)" || falha "external.desc deveria ter name: LUME"
for p in lume lume-core-pcsx-rearmed lume-core-snes9x2010; do
    grep -q "package/$p/Config.in" "$EXT/Config.in" && ok "Config.in inclui $p" || falha "Config.in do external sem $p"
done
grep -q 'sce_module/lume_pcsx_rearmed.prx' "$EXT/package/lume-core-pcsx-rearmed/lume-core-pcsx-rearmed.mk" && grep -q '"PCSX ReARMed", "pcsx_rearmed"' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && ok "core PS1 com o nome que o Lume procura" || falha "nome do core PS1 diferente do MODS do lume_retro.cpp"
grep -q 'sce_module/lume_snes9x2010.prx' "$EXT/package/lume-core-snes9x2010/lume-core-snes9x2010.mk" && grep -q '"Snes9x 2010", "snes9x2010"' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && ok "core SNES com o nome que o Lume procura" || falha "nome do core SNES diferente do MODS do lume_retro.cpp"
grep -q 'S95lume' "$LX/post-build.sh" && grep -q 'lume-instalar-ssd' "$LX/post-build.sh" && grep -q 'mkdir -p "$TARGET_DIR/data"' "$LX/post-build.sh" \
    && ok "post-build: permissões do S95lume/instalador e pasta /data" || falha "post-build sem S95lume, lume-instalar-ssd ou /data"
# --- controles sem fio: placa RTL8822BE (Wi-Fi + Bluetooth) e controle de PS3 pelo cabo ---
for k in BR2_PACKAGE_LINUX_FIRMWARE_RTL_RTW88 BR2_PACKAGE_LINUX_FIRMWARE_RTL_88XX_BT BR2_PACKAGE_BLUEZ5_UTILS \
         BR2_PACKAGE_BLUEZ5_UTILS_CLIENT BR2_PACKAGE_BLUEZ5_UTILS_PLUGINS_SIXAXIS; do
    tem "$k=y" && ok "$k" || falha "defconfig sem $k=y"
done
for s in CONFIG_RTW88_8822BE=m CONFIG_BT_HCIBTUSB_RTL=y CONFIG_UHID=y; do
    grep -qxF "$s" "$LX/linux.fragment" && ok "kernel: $s" || falha "linux.fragment sem $s"
done
grep -qx 'ClassicBondedOnly=false' "$LX/overlay/etc/bluetooth/input.conf" && ok "BlueZ aceita o controle de PS3 (ClassicBondedOnly=false)" || falha "input.conf sem ClassicBondedOnly=false"
grep -qx 'AutoEnable=true' "$LX/overlay/etc/bluetooth/main.conf" && ok "Bluetooth liga no boot" || falha "main.conf sem AutoEnable=true"
grep -q 'S41lume-bluetooth' "$LX/post-build.sh" && grep -q 'lume-parear-controle' "$LX/post-build.sh" && ok "post-build: permissões do Bluetooth" || falha "post-build sem S41lume-bluetooth/lume-parear-controle"
# o instalador nunca apaga sem a confirmação explícita
sh "$LX/overlay/usr/bin/lume-instalar-ssd" /dev/nao-existe >/dev/null 2>&1 && falha "lume-instalar-ssd rodou sem --apagar-tudo" || ok "lume-instalar-ssd exige --apagar-tudo"
sh "$LX/overlay/usr/bin/lume-instalar-ssd" /dev/nao-existe --apagar-tudo >/dev/null 2>&1 && falha "lume-instalar-ssd aceitou disco que não existe" || ok "lume-instalar-ssd recusa disco que não existe"

# --- o boot acha a raiz pelo PARTUUID: grub.cfg e genimage.cfg têm que concordar ---
SIG=$(sed -n 's/^[[:space:]]*disk-signature = 0x\([0-9a-fA-F]\{8\}\).*/\1/p' "$LX/genimage.cfg" | tr 'A-F' 'a-f')
[ -n "$SIG" ] || falha "genimage.cfg sem disk-signature"
grep -q "root=PARTUUID=$SIG-01" "$LX/grub.cfg" && ok "grub.cfg usa PARTUUID=$SIG-01" || falha "grub.cfg nao usa root=PARTUUID=$SIG-01 (assinatura do genimage.cfg)"
grep -q 'root=/dev/sd' "$LX/grub.cfg" && falha "grub.cfg nao pode usar /dev/sdX (com o SSD ligado o pendrive deixa de ser sda)" || ok "grub.cfg sem /dev/sdX"

# --- acesso remoto: só chave, nunca senha nem chave privada no repositório ---
# a imagem distribuída não leva chave; só a de diagnóstico, pedida com LUME_DIAG_SSH=1
[ -z "$(find "$LX/overlay" -name 'authorized_keys*')" ] && ok "imagem normal sem chave de SSH no overlay" || falha "há chave de SSH dentro do overlay distribuído"
tem "BR2_ROOTFS_OVERLAY=\"$LX/overlay\"" && ! grep -q "$LX/diag" "$OUT" && ok "defconfig normal não inclui a chave de diagnóstico" || falha "defconfig normal inclui o diag"
LUME_DIAG_SSH=1 sh "$LX/prepare-defconfig.sh" "$T/br" "$REPO" "$T/defconfig-diag" || falha "prepare-defconfig.sh (diagnóstico) com erro"
grep -qxF "BR2_ROOTFS_OVERLAY=\"$LX/overlay $LX/diag\"" "$T/defconfig-diag" && ok "diagnóstico só quando pedido (LUME_DIAG_SSH=1)" || falha "LUME_DIAG_SSH=1 não incluiu o diag"
grep -q '^ssh-ed25519 ' "$LX/diag/root/.ssh/authorized_keys" 2>/dev/null && [ -e "$LX/diag/etc/lume-ssh-diag" ] && ok "diag com chave publica ed25519 e marca" || falha "diag sem chave ed25519 ou sem marca"
grep -qF 'etc/lume-ssh-diag' "$REPO/.github/workflows/bartop.yml" && ok "Bartop - publicar recusa imagem de diagnóstico" || falha "bartop.yml publicaria imagem com chave"
# boot (S45lume-ssh) numa raiz de mentira: chave inventada, e a antiga (a que ia nas imagens) some
S45="$LX/overlay/etc/init.d/S45lume-ssh"
if [ -f "$S45" ]; then
    ANTIGA=$(sed -n 's/^ANTIGA=//p' "$S45"); R45="$T/raiz-ssh"; K="$R45/root/.ssh/authorized_keys"
    boot() { LUME_RAIZ="$R45" sh "$S45" start; }
    prepara() { rm -rf "$R45"; mkdir -p "$R45/root/.ssh" "$R45/etc" "$R45/data"; printf 'ssh-ed25519 %s lume-diag\nssh-ed25519 AAAAminha-teste eu\n' "$ANTIGA" > "$K"; }
    prepara; boot
    ! grep -qF "$ANTIGA" "$K" && grep -q 'AAAAminha-teste' "$K" && ok "ssh: atualização retira a chave antiga e deixa a da pessoa" || falha "ssh: chave antiga ficou (ou a da pessoa sumiu)"
    prepara; mkdir -p "$R45/data/lume-ssh"; printf 'ssh-ed25519 %s lume-diag\r\n' "$ANTIGA" > "$R45/data/lume-ssh/authorized_keys"; boot; boot
    [ "$(grep -cF "$ANTIGA" "$K")" = 1 ] && ok "ssh: quem pôs a chave em /data continua com acesso" || falha "ssh: chave de /data não valeu"
    prepara; : > "$R45/etc/lume-ssh-diag"; boot
    grep -qF "$ANTIGA" "$K" && ok "ssh: imagem de diagnóstico mantém a chave" || falha "ssh: diagnóstico perdeu a chave"
    [ "$ANTIGA" = "$(awk '{print $2; exit}' "$LX/diag/root/.ssh/authorized_keys")" ] && ok "ssh: a chave retirada é a das imagens antigas" || falha "ssh: ANTIGA diferente da chave de diagnóstico"
else
    falha "falta o S45lume-ssh"
fi
grep -q 'S45lume-ssh' "$LX/post-build.sh" && ok "post-build: permissão do S45lume-ssh" || falha "post-build sem S45lume-ssh"
grep -q 'DROPBEAR_ARGS="[^"]*-s' "$LX/overlay/etc/default/dropbear" && ok "dropbear sem senha (-s)" || falha "dropbear deveria usar -s"
if grep -rlE -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' --exclude-dir=tests "$REPO/linux" >/dev/null 2>&1; then falha "ha chave privada dentro de linux/"; else ok "nenhuma chave privada em linux/"; fi

# --- emuladores (linux/cores/cores.tsv): o Lume conhece cada um e os pacotes gerados estão em dia ---
TSV="$REPO/linux/cores/cores.tsv"
for arq in $(grep -v '^#' "$TSV" | grep -v '^$' | cut -f1); do
    grep -qE "\{\"[^\"]+\", \"$arq\", \"[a-z0-9_]+\"\}" "$REPO/ps4/SDL2/lume_retro.cpp" && ok "core $arq está no MODS do lume_retro.cpp" || falha "core $arq não está no MODS do lume_retro.cpp"
    tem "BR2_PACKAGE_LUME_CORE_$(echo "$arq" | tr 'a-z' 'A-Z')=y" || falha "defconfig sem o core $arq"
done
awk -F'\t' '!/^#/ && NF && NF != 9 { print "linha " NR " com " NF " colunas"; e = 1 } END { exit e }' "$TSV" && ok "cores.tsv com 9 colunas por linha" || falha "cores.tsv com colunas faltando"
mkdir -p "$T/ext/package" && cp -r "$EXT/package/." "$T/ext/package/" && cp "$EXT/Config.in" "$T/ext/"
sh "$REPO/linux/cores/gerar-pacotes.sh" "$T/ext" && diff -r "$EXT/package" "$T/ext/package" >/dev/null && diff "$EXT/Config.in" "$T/ext/Config.in" >/dev/null \
    && ok "pacotes dos cores em dia com cores.tsv" || falha "rode sh linux/cores/gerar-pacotes.sh (pacotes diferentes da tabela)"
grep -q 'nds|zip", K_DESMUME' "$REPO/ps4/SDL2/lume_retro.cpp" && ! grep -q '|md|sega32x"' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && ok "consoles novos do desktop (DS...) e 32X fora do Mega Drive" || falha "SYSTEMS sem os consoles do desktop"

grep -q -- "--no-as-needed -lm" "$REPO/linux/app/Makefile" && ok "Lume liga a libm (cores como o PUAE precisam)" || falha "linux/app/Makefile sem -lm"
# --- loja do Bartop: só a lista de ROMs do desktop (sempre a do main) e sem as abas de PS4 ---
awk '/^#if defined\(LUME_LINUX\)/,/^#else/' "$REPO/ps4/SDL2/main.cpp" > "$T/feeds-linux"
grep -q 'main/desktop/app/archive-roms.json", LUME_FEED_ROMS' "$T/feeds-linux" && [ "$(grep -c 'LUME_FEED_' "$T/feeds-linux")" = 1 ] \
    && ok "Bartop lê só a lista de ROMs do desktop (main)" || falha "FEEDS do Linux deveria ter só o archive-roms.json do desktop"
grep -q 'static const int NAV_TABS\[\] = {TAB_JOGOS, TAB_ROMS, TAB_IPTV, TAB_LIB, TAB_TV, TAB_DOWNLOADS, TAB_COMM, TAB_SETTINGS};' "$REPO/ps4/SDL2/lume_core.cpp" \
    && ok "abas do Bartop: Jogos, Loja (ROMs), TV ao vivo, Emuladores, TV, Downloads, Comunidade, Ajustes" || falha "NAV_TABS do Linux com abas de PS4"

# --- troca de monitor: a assinatura muda com outro monitor/resolução e ignora saídas desligadas ---
if command -v cc >/dev/null 2>&1; then
    D="$T/drm"; mkdir -p "$D/card0-HDMI-A-1" "$D/card0-DVI-I-1" "$D/card0-VGA-1" "$D/version"
    echo connected > "$D/card0-HDMI-A-1/status"; printf '1360x768\n1280x720\n' > "$D/card0-HDMI-A-1/modes"
    echo disconnected > "$D/card0-DVI-I-1/status"; : > "$D/card0-DVI-I-1/modes"
    echo disconnected > "$D/card0-VGA-1/status"
    cc -I "$REPO/linux/app/compat" -o "$T/teste-monitor" "$REPO/linux/tests/teste-monitor.c" || falha "teste-monitor não compilou"
    A1=$("$T/teste-monitor" "$D")
    [ "$A1" = "card0-HDMI-A-1=1360x768;" ] && ok "monitor: TV 1360x768 pelo HDMI" || falha "assinatura inesperada: $A1"
    echo disconnected > "$D/card0-HDMI-A-1/status"; echo connected > "$D/card0-DVI-I-1/status"; printf '800x600\n640x480\n' > "$D/card0-DVI-I-1/modes"
    A2=$("$T/teste-monitor" "$D")
    [ "$A2" = "card0-DVI-I-1=800x600;" ] && [ "$A2" != "$A1" ] && ok "monitor: troca para o projetor 800x600 é percebida" || falha "troca de monitor não percebida: $A2"
    grep -q 'lume_linux_monitor_mudou(SDL_GetTicks()) && !coverPaused' "$REPO/ps4/SDL2/main.cpp" && ok "menu reabre o Lume quando o monitor muda (fora do jogo)" || falha "main.cpp não vigia o monitor"
else
    echo "aviso: sem compilador C, teste do monitor pulado"
fi

# --- catálogo oficial do desktop: o Bartop só baixa as ROMs; o PS4 continua com todas as listas ---
if command -v cc >/dev/null 2>&1; then
    cc -DLUME_LINUX -I "$REPO/ps4/SDL2" -o "$T/oficial-linux" "$REPO/linux/tests/oficial/teste-oficial.c" && cc -I "$REPO/ps4/SDL2" -o "$T/oficial-ps4" "$REPO/linux/tests/oficial/teste-oficial.c" || falha "teste do catálogo oficial não compilou"
    [ "$("$T/oficial-linux")" = "roms" ] && ok "catálogo oficial no Bartop: só a lista de ROMs" || falha "Bartop baixaria listas de PS4: $("$T/oficial-linux")"
    case "$("$T/oficial-ps4")" in jogos,*roms,compactados) ok "catálogo oficial no PS4: listas de sempre";; *) falha "PS4 perdeu listas do catálogo oficial";; esac
else
    echo "aviso: sem compilador C, teste do catálogo oficial pulado"
fi

# --- Loja de ROMs: botões de console na ordem do desktop 2.9.8 (mais jogos primeiro, empate pelo nome) ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/ps4/SDL2" -o "$T/ordem-consoles" "$REPO/linux/tests/ordem-consoles/teste-ordem-consoles.c" || falha "teste da ordem dos consoles não compilou"
    O=$("$T/ordem-consoles")
    [ "$O" = "SNES 120, Saturn 90, atari 2600 40, Mega Drive 40, NES 40" ] && ok "loja: consoles do que tem mais jogos para o que tem menos" || falha "ordem dos consoles inesperada: $O"
else
    echo "aviso: sem compilador C, teste da ordem dos consoles pulado"
fi
grep -q "lume_ordem_consoles(quantos, nomes, tem, nSys, ordem)" "$REPO/ps4/SDL2/lume_core.cpp" && ok "loja de ROMs usa a ordem do desktop" || falha "lume_core.cpp não usa lume_ordem_consoles"

# --- Jogo que não abre por falta de BIOS: mensagem em português, com a pasta (linhas de log inventadas) ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/ps4/SDL2" -o "$T/bios" "$REPO/linux/tests/bios/teste-bios.c" || falha "teste da BIOS não compilou"
    "$T/bios" > "$T/bios.out"
    for esperado in '11100' 'Falta a BIOS deste console para o emulador (Core Teste): coloque o arquivo na pasta bios (/data/lume/bios)' \
                    'O emulador (Core Teste) não conseguiu abrir este arquivo'; do
        grep -qxF "$esperado" "$T/bios.out" && ok "bios: $esperado" || { falha "bios: faltou '$esperado'"; cat "$T/bios.out"; }
    done
else
    echo "aviso: sem compilador C, teste da BIOS pulado"
fi
grep -q 'lume_msg_falha(err, sizeof err, C->name, coreFaltaBios)' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -qF 'if (coreFaltaBios) lume_system_warn(sys, "Falta a BIOS");' "$REPO/ps4/SDL2/lume_retro.cpp" && ok "emulador avisa a falta de BIOS, também no cartão do console" || falha "lume_retro.cpp não usa lume_msg_falha"

# --- ROM com link de torrent: vai para o torrent (antes o cliente de links comuns tentava para sempre) e para a pasta do console ---
if command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/rom-bt"
    c++ -O1 -std=gnu++17 -I "$REPO/ps4/SDL2" -o "$T/rom-torrent" "$REPO/linux/tests/rom-torrent/teste-rom-torrent.cpp" || falha "teste-rom-torrent não compilou"
    O=$("$T/rom-torrent" "$T/rom-bt" | tr '\n' ';')
    [ "$O" = "fontes=12200;arquivo=/roms/Jogo Teste.sfc;repetido=/roms/Jogo Teste (2).sfc;cue=/roms/Disco/a.cue;faixa_junto=1;maior=/roms/Sub/x/maior.iso;zip=/roms/Zip/j.zip;nada=o torrent não tem arquivo que este emulador abra;nada_ficou=1;" ] \
        && grep -qF 'result = downloadRomTorrent(romUrl(*next)' "$REPO/ps4/SDL2/main.cpp" && grep -qF 'romWorker, "lume-rom-bt", 1 << 20, (void*)1' "$REPO/ps4/SDL2/main.cpp" \
        && ok "ROM com link de torrent baixa pelo torrent e vai para a pasta do console" || falha "ROM por torrent: $O"
else
    echo "aviso: sem compilador C++, teste da ROM por torrent pulado"
fi

# --- Torrent maior que 96 MB baixa até o fim, também depois de fechar e abrir (antes parava em 96 MB) ---
if command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/partes"
    c++ -O1 -std=gnu++17 -I "$REPO/ps4/torrent/include" -o "$T/torrent-partes" \
        "$REPO/linux/tests/torrent-partes/teste-partes.cpp" "$REPO/ps4/torrent/src/piece_manager.cpp" "$REPO/ps4/torrent/src/metainfo.cpp" "$REPO/ps4/torrent/src/bencode.cpp" \
        || falha "teste das partes do torrent não compilou"
    O=$("$T/torrent-partes" "$T/partes" | tr '\n' ';'); rm -rf "$T/partes"
    [ "$O" = "abertas=96;baixadas=130;retomadas=100 fim=130;" ] \
        && ok "torrent maior que 96 MB baixa inteiro" || falha "partes do torrent: $O"
else
    echo "aviso: sem compilador C++, teste das partes do torrent pulado"
fi

# --- Loja do Bartop (núcleo de verdade): mostra os jogos publicados, de todos os consoles, e não os já baixados ---
if command -v c++ >/dev/null 2>&1; then
    c++ -O1 -std=gnu++17 -fno-exceptions -DLUME_LINUX -w -I "$REPO/ps4/SDL2" -o "$T/loja" \
        "$REPO/linux/tests/loja/teste-loja.cpp" "$REPO/ps4/SDL2/lume_core.cpp" "$REPO/linux/tests/iptv/iptv-falso.cpp" || falha "teste da Loja não compilou"
    O=$("$T/loja" | tr '\n' ';')
    [ "$O" = "abre=Teste B1;outro console=Teste A2;depois do download=Teste A2;detalhes=Baixado A;" ] \
        && ok "Loja: jogos publicados aparecem e a escolha não muda sozinha" || falha "Loja do Bartop: $O"
else
    echo "aviso: sem compilador C++, teste da Loja pulado"
fi
# --- ROMs com o mesmo nome e console: um card com opções de download (núcleo de verdade) ---
if command -v c++ >/dev/null 2>&1; then
    c++ -O1 -std=gnu++17 -fno-exceptions -DLUME_LINUX -w -I "$REPO/ps4/SDL2" -o "$T/grupos" \
        "$REPO/linux/tests/loja/teste-grupos.cpp" "$REPO/ps4/SDL2/lume_core.cpp" "$REPO/linux/tests/iptv/iptv-falso.cpp" || falha "teste dos grupos de ROMs não compilou"
    O=$("$T/grupos" | tr '\n' ';')
    [ "$O" = "cards=5;capa=sim sim;opcoes=1 2 3 1;baixada=2 joga;" ] && ok "ROMs iguais viram um card com opções" || falha "grupos de ROMs: $O"
fi
# --- controle de PS3 no cabo, ainda não tocado, não segura "cima" sozinho ---
if command -v c++ >/dev/null 2>&1; then
    c++ -I "$REPO/linux/app/compat" -o "$T/direcional" "$REPO/linux/tests/direcional/teste-direcional.cpp" || falha "teste-direcional não compilou"
    O=$("$T/direcional")
    [ "$O" = "128 128 128 128;128 128 128 128;0 0 128 128;128 255 0 128;" ] && grep -qF 'lume_direcionais(eixos, pos);' "$REPO/linux/app/compat/orbis_linux.cpp" \
        && ok "controle parado não move o foco" || falha "direcionais: $O"
fi
grep -qF 'if (SDL_ThreadID() == padThread) SDL_PumpEvents();' "$REPO/linux/app/compat/orbis_linux.cpp" \
    && ok "menu de pausa obedece ao controle de verdade" || falha "menu de pausa não lê o controle de verdade"
# o Bartop tem canal próprio: nunca o PKG do PS4
sed -n '/^#ifdef LUME_LINUX   \/\/ Bartop: versão e canal/,/^#else/p' "$REPO/ps4/SDL2/main.cpp" | grep -q 'release/bartop' \
    && ok "Bartop não oferece a atualização do PS4" || falha "Bartop oferece o PKG do PS4"
grep -qE '^[0-9]+\.[0-9]+\.[0-9]+.?$' "$REPO/linux/VERSAO" && ok "versão do Bartop" || falha "linux/VERSAO não é X.Y.Z"
if [ "$(uname -s)" = Linux ] && command -v cc >/dev/null 2>&1 && command -v xz >/dev/null 2>&1; then
    sh "$REPO/linux/tests/atualizacao.sh" || falha "atualização do Bartop"
fi
grep -qF 'case LUME_ACT_PLAY: return "Jogar"' "$REPO/ps4/SDL2/lume_core.cpp" \
    && ok "Loja: o botão do jogo baixado diz Jogar" || falha "Loja: o botão do jogo baixado não diz Jogar"

# --- Comunidade: salas, mensagens (acento, aspas, emoji, horário de Brasília) e envio, com API inventada ---
if command -v c++ >/dev/null 2>&1 && pkg-config --exists sdl2 2>/dev/null; then
    if c++ -std=gnu++17 -I "$REPO/ps4/SDL2" -o "$T/teste-comunidade" "$REPO/linux/tests/comunidade/teste-comunidade.cpp" "$REPO/ps4/SDL2/lume_comunidade.cpp" $(pkg-config --cflags --libs sdl2) 2> "$T/comm.err"; then
        "$T/teste-comunidade" > "$T/comm.out" 2>&1
        for esperado in 'sala: Geral | Papo livre sobre jogos | 3 aqui | 12' 'sala: Retrô |  | 0 aqui | 0' \
                        'msg: Jogador Teste | 04/12 22:30 | outra | Olá, "pessoal"!' 'msg: Eu Teste | 04/12 23:05 | minha | Café' \
                        'enviado: POST {"room":"geral","text":"Oi \"todos\"\nlinha 2"}' 'json: aé🎮b' 'regra: Respeite todo mundo.'; do
            grep -qxF "$esperado" "$T/comm.out" && ok "comunidade: $esperado" || { falha "comunidade: faltou '$esperado'"; cat "$T/comm.out"; }
        done
    else
        falha "teste da Comunidade não compilou"; head -n 20 "$T/comm.err"
    fi
else
    echo "aviso: sem c++/SDL2, teste da Comunidade pulado"
fi

# --- sem AVX (Pentium G2030): só as somas de verificação escolhidas em tempo de execução podem ter ---
SA="$REPO/linux/tools/sem-avx.sh"
cat > "$T/avx-ok" <<'DESM'
0000000000001000 <retro_run>:
    1000:	66 0f ef c0          	pxor   %xmm0,%xmm0
0000000000002000 <rd_adler_blocks32>:
    2000:	c5 fd ef c0          	vpxor  %ymm0,%ymm0,%ymm0
0000000000003000 <crc32_vpclmul.constprop.0>:
    3000:	62 f3 7d 48 44 c1 00 	vpclmulqdq $0x0,%zmm1,%zmm0,%zmm0
0000000000004000 <LzFind_SaturSub_256>:
    4000:	c5 fd d8 c1          	vpsubusw %ymm1,%ymm0,%ymm0
DESM
cat > "$T/avx-ruim" <<'DESM'
0000000000001000 <S9xMainLoop>:
    1000:	c5 f8 28 c1          	vmovaps %xmm1,%xmm0
DESM
sh "$SA" - < "$T/avx-ok" >/dev/null && ok "sem-avx aceita o AVX das rotinas escolhidas em tempo de execução" || falha "sem-avx recusou CRC32/Adler liberados"
sh "$SA" - < "$T/avx-ruim" >/dev/null && falha "sem-avx deveria recusar AVX fora das rotinas liberadas" || ok "sem-avx recusa AVX no resto do código"
grep -q 'linux/tools/sem-avx.sh' "$REPO/.github/workflows/linux.yml" && ok "imagem confere AVX com sem-avx.sh" || falha "linux.yml não usa sem-avx.sh"
# --- sintaxe dos scripts ---
for f in "$LX/prepare-defconfig.sh" "$LX/post-build.sh" "$LX/overlay/etc/init.d/S99lume-diag" "$LX/overlay/usr/bin/lume-diag-report" \
         "$LX/overlay/etc/init.d/S30lume-audio" "$LX/overlay/usr/bin/lume-audio" \
         "$LX/overlay/etc/init.d/S95lume" "$LX/overlay/usr/bin/lume-instalar-ssd" \
         "$LX/overlay/etc/init.d/S41lume-bluetooth" "$LX/overlay/usr/bin/lume-parear-controle" "$REPO/linux/tools/sem-avx.sh" \
         "$LX/overlay/etc/init.d/S11lume-logo" "$LX/overlay/usr/bin/lume-logo"; do
    sh -n "$f" && ok "sintaxe: ${f#$REPO/}" || falha "sintaxe: ${f#$REPO/}"
done

# --- o fragmento do kernel traz o que a tela e os controles precisam ---
for s in CONFIG_FRAMEBUFFER_CONSOLE=y CONFIG_DRM_FBDEV_EMULATION=y CONFIG_HID_SONY=m CONFIG_HID_PLAYSTATION=m CONFIG_LEDS_CLASS_MULTICOLOR=y CONFIG_BT_HCIBTUSB=m CONFIG_SATA_AHCI=y CONFIG_DRM_NOUVEAU=m CONFIG_SND_HDA_CODEC_REALTEK=m CONFIG_SND_HDA_CODEC_HDMI=m CONFIG_SND_DYNAMIC_MINORS=y; do
    grep -qxF "$s" "$LX/linux.fragment" && ok "kernel: $s" || falha "linux.fragment sem $s"
done
# O /dev/uinput do Modo TV: o UINPUT fica dentro de INPUT_MISC; sem ele o kernel descarta o UINPUT em silêncio.
for s in CONFIG_INPUT_MISC=y CONFIG_INPUT_UINPUT=y; do
    grep -qxF "$s" "$LX/linux.fragment" && ok "kernel: $s" || falha "linux.fragment sem $s"
done

# --- saída de som: P2 por padrão, HDMI selecionável (aplay -l do PC de teste: Pentium G2030 + GT 440) ---
grep -q 'S30lume-audio' "$LX/post-build.sh" && grep -q 'usr/bin/lume-audio' "$LX/post-build.sh" \
    && ok "post-build dá permissão ao lume-audio" || falha "post-build sem chmod do lume-audio/S30lume-audio"
cat > "$T/aplay-l" <<'EOF'
**** List of PLAYBACK Hardware Devices ****
card 0: PCH [HDA Intel PCH], device 0: Generic Analog [Generic Analog]
  Subdevices: 1/1
card 1: NVidia [HDA NVidia], device 3: Generic Digital [Generic Digital]
  Subdevices: 1/1
card 1: NVidia [HDA NVidia], device 7: Generic Digital [Generic Digital]
  Subdevices: 1/1
EOF
mkdir -p "$T/etc"
LA="$LX/overlay/usr/bin/lume-audio"
export LUME_AUDIO_ETC="$T/etc" APLAY_L="$T/aplay-l"
sh "$LA" aplicar >/dev/null
grep -q 'hw:PCH,0' "$T/etc/asound.conf" && ok "lume-audio: sem escolha guardada usa a P2 (hw:PCH,0)" || falha "lume-audio: padrão deveria ser hw:PCH,0"
sh "$LA" hdmi >/dev/null
grep -q 'hw:NVidia,3' "$T/etc/asound.conf" && [ "$(cat "$T/etc/lume-audio")" = hdmi ] \
    && ok "lume-audio hdmi: hw:NVidia,3 e escolha guardada" || falha "lume-audio hdmi: esperado hw:NVidia,3 e /etc/lume-audio=hdmi"
sh "$LA" aplicar >/dev/null
grep -q 'hw:NVidia,3' "$T/etc/asound.conf" && ok "lume-audio aplicar mantém a escolha (HDMI) no boot" || falha "lume-audio aplicar perdeu a escolha"
sh "$LA" p2 >/dev/null
grep -q 'hw:PCH,0' "$T/etc/asound.conf" && ok "lume-audio p2 volta para a placa-mãe" || falha "lume-audio p2 não voltou para hw:PCH,0"
grep -v 'Analog' "$T/aplay-l" > "$T/aplay-sem-p2"
APLAY_L="$T/aplay-sem-p2" sh "$LA" p2 >/dev/null 2>&1 && falha "lume-audio p2 sem placa analógica deveria falhar" || ok "lume-audio p2 sem placa analógica avisa e falha"
# Configurações › Saída de som do Lume (settings.txt em /data) vale mais que /etc no boot
echo p2 > "$T/etc/lume-audio"
printf 'grid=0\nsom=1\n' > "$T/settings.txt"
LUME_SETTINGS="$T/settings.txt" sh "$LA" aplicar >/dev/null
grep -q 'hw:NVidia,3' "$T/etc/asound.conf" && ok "lume-audio aplicar usa a escolha do Lume (som=1 -> HDMI)" || falha "lume-audio aplicar ignorou som=1 do Lume"
printf 'som=0\n' > "$T/settings.txt"
LUME_SETTINGS="$T/settings.txt" sh "$LA" aplicar >/dev/null
grep -q 'hw:PCH,0' "$T/etc/asound.conf" && ok "lume-audio aplicar usa a escolha do Lume (som=0 -> P2)" || falha "lume-audio aplicar ignorou som=0 do Lume"
unset LUME_AUDIO_ETC APLAY_L

# --- Configurações do Bartop: som, resolução e formato na tela de Configurações e aplicados pelo main.cpp ---
for chave in '"som", "Sa' '"tela_res", "Resolu' '"tela_formato", "Formato'; do
    grep -qF "{$chave" "$REPO/ps4/SDL2/lume_core.cpp" && ok "configurações do Bartop: {$chave…" || falha "lume_core.cpp sem a opção {$chave…"
done
grep -q 'lume_linux_create_window_res(FRAME_WIDTH, FRAME_HEIGHT' "$REPO/ps4/SDL2/main.cpp" && grep -q 'lume_linux_aplicar();' "$REPO/ps4/SDL2/main.cpp" \
    && ok "main.cpp abre na resolução escolhida e aplica as mudanças" || falha "main.cpp não usa as configurações do Bartop"
if command -v cc >/dev/null 2>&1 && pkg-config --exists sdl2 2>/dev/null; then
    cc -I "$REPO/linux/app/compat" -o "$T/config-tela" "$REPO/linux/tests/tela/teste-config-tela.c" $(pkg-config --cflags --libs sdl2) || falha "teste-config-tela não compilou"
    "$T/config-tela" > "$T/config-tela.out"
    for esperado in 'som=1 res=7 formato=1 falta=-1 nulo=-1' '1024x768 -> 1 1024x768' 'Automática -> 0 0x0' 'fit 800x600 -> 0,75 800x450' \
        'largura 1440 1440 1440 1920 1920 1920 1920' '4:3 800x600 -> 0,0 800x600'; do
        grep -qxF "$esperado" "$T/config-tela.out" && ok "tela: $esperado" || { falha "tela: faltou '$esperado'"; cat "$T/config-tela.out"; }
    done
    # SIGTERM (killall lume) tem que fechar o Lume de verdade, senão o S95lume abre um segundo
    cc -I "$REPO/linux/app/compat" -o "$T/fechar" "$REPO/linux/tests/fechar/teste-fechar.c" $(pkg-config --cflags --libs sdl2) || falha "teste-fechar não compilou"
    O=$("$T/fechar" | tr '\n' ' ')
    [ "$O" = "antes=0 emulador=1 depois=1 " ] && ok "SIGTERM fecha o Lume (menu e emulador)" || falha "SIGTERM não fecha o Lume: $O"
    # fechar não roda as limpezas do exit() com a sincronização ainda usando a rede (caía ao fechar)
    cc -I "$REPO/linux/app/compat" -o "$T/sair" "$REPO/linux/tests/fechar/teste-sair.c" $(pkg-config --cflags --libs sdl2) || falha "teste-sair não compilou"
    O=$("$T/sair"; echo "saida=$?")
    [ "$O" = "fechando
saida=0" ] && ! grep -q 'SDL_Quit(); exit(0)' "$REPO/ps4/SDL2/main.cpp" && ok "o Lume fecha sem desmontar a rede em uso" || falha "fechar o Lume: $O"
    # foto da tela pela rede (lume-botao foto) com a tela parada
    cc -I "$REPO/linux/app/compat" -o "$T/foto" "$REPO/linux/tests/foto/teste-foto.c" $(pkg-config --cflags --libs sdl2) || falha "teste-foto não compilou"
    O=$("$T/foto" | tr '\n' ' ')
    [ "$O" = "sem pedido=0 com pedido=1 foto=1 depois=0 " ] && ok "foto da tela sai mesmo com a tela parada" || falha "foto da tela: $O"
    grep -q 'lume_tick(dt) || lume_linux_foto_pedida()' "$REPO/ps4/SDL2/main.cpp" && grep -A6 'static void mostraQuadro()' "$REPO/ps4/SDL2/lume_app_tela.h" | grep -q 'lume_linux_foto(frame);' && ok "laço principal desenha quando pedem a foto" || falha "main.cpp não atende o pedido de foto"
    grep -A3 'static uint32_t menuButtons(' "$REPO/ps4/SDL2/lume_pausa.h" | grep -q 'fotoMenu()' && ok "foto da tela sai no menu de pausa" || falha "menu de pausa não atende o pedido de foto"
    grep -q 'lume_linux_pedido_fechar(&e)' "$REPO/ps4/SDL2/main.cpp" && grep -q 'lume_linux_fechar_pendente()' "$REPO/ps4/SDL2/lume_retro.cpp" \
        && ok "menu e emulador atendem o SIGTERM" || falha "main.cpp/lume_retro.cpp não atendem o SIGTERM"
else
    echo "aviso: sem cc/SDL2, teste das configurações de tela pulado"
fi

# --- uma queda deixa no log onde foi ---
if [ "$(uname -s)" = Linux ] && command -v cc >/dev/null 2>&1; then
    cc -rdynamic -I "$REPO/linux/app/compat" -o "$T/queda" "$REPO/linux/tests/queda/teste-queda.c" || falha "teste-queda não compilou"
    O=$(sh -c '"$1"; echo "saida=$?"' - "$T/queda" 2>&1)
    case "$O" in *"queda: sinal 11, endereco 0x10"*funcao_que_cai*saida=139*) grep -q 'lume_queda_instalar();' "$REPO/ps4/SDL2/main.cpp" && ok "queda do Lume fica explicada no log" || falha "main.cpp não instala o registro de queda";; *) falha "registro de queda: $O";; esac
fi

# --- vários jogadores: adaptador certo em cada console, até 8 no Bartop ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/ps4/SDL2" -I "$REPO/ps4/vendor/cores/include" -o "$T/jogadores" "$REPO/linux/tests/jogadores/teste-jogadores.c" || falha "teste-jogadores não compilou"
    "$T/jogadores" > "$T/jogadores.txt"
    if diff "$REPO/linux/tests/jogadores/esperado.txt" "$T/jogadores.txt" && grep -q "if (port >= LUME_MAX_JOG || inputBlocked)" "$REPO/ps4/SDL2/lume_retro.cpp" \
        && grep -q "MAX_LOGIN_USERS 8" "$REPO/linux/app/compat/orbis/orbis_compat.h"; then ok "vários jogadores: adaptador de cada console"; else falha "vários jogadores"; fi
fi

# --- cada jogo começa com o emulador limpo (Atari 800 depois do 5200; SuperGrafx depois do PC Engine) ---
if [ "$(uname -s)" = Linux ] && command -v c++ >/dev/null 2>&1; then
    cc -shared -fPIC -o "$T/inventado.so" "$REPO/linux/tests/modulos/core-inventado.c" && c++ -I "$REPO/linux/app/compat" -o "$T/modulos" "$REPO/linux/tests/modulos/teste-modulos.cpp" -ldl || falha "teste-modulos não compilou"
    O=$("$T/modulos" "$T/inventado.so")
    [ "$O" = "1 2 | 0 0 | 1 | -1 0" ] && grep -q '^    unloadCores();' "$REPO/ps4/SDL2/lume_retro.cpp" && ok "emulador sai da memória entre um jogo e outro" || falha "emulador na memória: $O"
fi

# --- ajustes por console: MSX com a BIOS que existe, .bin do Atari 5200, BIOS livre na imagem ---
if command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/console/bios"
    c++ -I "$REPO/ps4/SDL2" -o "$T/console/teste" "$REPO/linux/tests/console/teste-console.cpp" || falha "teste-console não compilou"
    (cd "$T/console" && ./teste > saida.txt)
    if diff "$REPO/linux/tests/console/esperado.txt" "$T/console/saida.txt" && grep -q 'lume_console_opcao(SYSTEMS' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q 'lume_console_vira_a52(S.folder' "$REPO/ps4/SDL2/lume_retro.cpp" \
        && [ "$(wc -c < "$REPO/linux/app/bios-livre/MSX.ROM")" -eq 32768 ] && grep -q 'bios-livre' "$REPO/linux/app/Makefile"; then ok "MSX e Atari 5200 abrem no modo certo"; else falha "ajustes por console"; fi
fi

# --- abertura original do console: ligada por padrão, só com a BIOS no lugar, e com a opção no menu do jogo ---
if command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/abertura/bios"
    c++ -I "$REPO/ps4/SDL2" -o "$T/abertura/teste" "$REPO/linux/tests/abertura/teste-abertura.cpp" || falha "teste-abertura não compilou"
    (cd "$T/abertura" && ./teste > saida.txt)
    if diff "$REPO/linux/tests/abertura/esperado.txt" "$T/abertura/saida.txt" && grep -q 'lume_abertura_forca(SYSTEMS' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -qF "if (!introFixo[0])" "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q 'case M_INTRO' "$REPO/ps4/SDL2/lume_pausa.h"; then
        ok "abertura do console"; else falha "abertura do console"; fi
fi

# --- ROM da loja vai para a pasta do console dela ---
if command -v node >/dev/null 2>&1; then node "$REPO/linux/tests/pastas/teste-pastas.js" && ok "cada console da loja tem a sua pasta" || falha "pastas dos consoles"; fi

# --- relógio para os emuladores: sem ele o Lutro não abre ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/ps4/SDL2" -I "$REPO/ps4/vendor/cores/include" -o "$T/perf" "$REPO/linux/tests/perf/teste-perf.c" || falha "teste-perf não compilou"
    O=$("$T/perf")
    [ "$O" = "1 1250 250 1 1 1" ] && grep -q "case RETRO_ENVIRONMENT_GET_PERF_INTERFACE: return lume_perf_preencher" "$REPO/ps4/SDL2/lume_retro.cpp" && ok "emuladores recebem o relógio (Lutro)" || falha "relógio dos emuladores: $O"
fi

# --- save normal: memory card de jogo com vários discos e gravação segura ---
if [ "$(uname -s)" = Linux ] && command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/saves"
    c++ -DLUME_LINUX -I "$REPO/ps4/SDL2" -o "$T/saves/teste" "$REPO/linux/tests/saves/teste-saves.cpp" || falha "teste-saves não compilou"
    (cd "$T/saves" && ./teste > saida.txt)
    if diff "$REPO/linux/tests/saves/esperado.txt" "$T/saves/saida.txt" && grep -q "lume_gravar_seguro(savePath, p, n)" "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q "lume_save_caminho(saveDir, base, " "$REPO/ps4/SDL2/lume_retro.cpp"; then
        ok "memory card: um por jogo, mesmo com vários discos, e gravado no disco"; else falha "save normal"; fi
fi

# --- emulador que chama o Lume sem dados (NULL) não derruba o Lume ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/ps4/SDL2" -I "$REPO/ps4/vendor/cores/include" -o "$T/ambiente" "$REPO/linux/tests/ambiente/teste-ambiente.c" || falha "teste-ambiente não compilou"
    O=$("$T/ambiente")
    [ "$O" = "existe=111 nao=000 segue=-1-1-1 comdados=-1" ] && grep -q 'lume_ambiente_sem_dados(cmd, data)' "$REPO/ps4/SDL2/lume_retro.cpp"         && ok "emulador que chama sem dados não derruba o Lume" || falha "chamada sem dados: $O"
fi

# --- Bartop desligado no botão com o PS1 aberto: o PS1 continua no modo rápido ---
if [ "$(uname -s)" = Linux ] && command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/ps1"
    sed -n '/^#define JIT_FILE/,/^static int optChoiceCount/p' "$REPO/ps4/SDL2/lume_retro.cpp" | grep -v '^static int optChoiceCount' | sed "s|/data/lume-retro|$T/ps1|" > "$T/ps1/jit-trecho.h"
    c++ -w -DLUME_LINUX -I "$T/ps1" -o "$T/ps1/teste" "$REPO/linux/tests/ps1/teste-ps1.cpp" || falha "teste-ps1 não compilou"
    O=$("$T/ps1/teste" | tail -n 1)
    [ "$O" = "rapido=1" ] && ok "PS1 continua rápido depois de desligar no botão" || falha "PS1 ficou no modo lento: $O"
fi

# --- sons do menu: saída de som de mentira, posse entre menu e jogo, falhas e atraso ---
if [ "$(uname -s)" = Linux ] && command -v c++ >/dev/null 2>&1; then
    sh "$REPO/linux/tests/som/teste-som.sh" "$T/som" > "$T/som.txt" 2>&1         && ok "sons do menu: até 50 ms, sem travar e sem disputar a saída com o jogo" || { falha "sons do menu:"; tail -n 40 "$T/som.txt"; }
fi
for s in mover aba confirmar voltar limite erro abertura; do
    cmp -s "$REPO/docs/visual/sons/$s.wav" "$REPO/ps4/assets/audio/menu-$s.wav" || falha "menu-$s.wav diferente de docs/visual/sons/$s.wav"
done

# --- jogo em silêncio não é jogo atrasado (frameskip) ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/ps4/SDL2" -o "$T/pulo" "$REPO/linux/tests/pulo/teste-pulo.c" || falha "teste-pulo não compilou"
    O=$("$T/pulo")
    [ "$O" = "liso=60 atrasado=15 mudo=1 semplaca=60" ] && grep -q 'skipVideo = lume_pular_quadro(' "$REPO/ps4/SDL2/lume_retro.cpp" \
        && ok "jogo em silêncio não perde quadros" || falha "frameskip: $O"
fi

# --- capas no Bartop: pacote que vem no app, capa que falha não repete sem parar, item sem capa procura pelo nome; ROM em .7z extrai ---
if command -v c++ >/dev/null 2>&1; then
    c++ -O1 -std=gnu++17 -I "$REPO/ps4/SDL2" -o "$T/capas" "$REPO/linux/tests/capas/teste-capas.cpp" "$REPO"/ps4/SDL2/lume_capas.c* || falha "teste-capas não compilou"
    O=$("$T/capas" "$T" | tr '\n' ';')
    [ "$O" = "espera=1010;semrede=10;cresce=10;chegou=0;cortado=12;pacotes=0:100 0:100 1:300 1:200 -1;destinos=0122313003;" ] \
        && grep -qF '{CAPAS_DONO, nullptr, 0}' "$REPO/ps4/SDL2/main.cpp" && grep -qF 'lume_retro_capa(lume_game_sys(g)' "$REPO/ps4/SDL2/main.cpp" && grep -qF 'lume_capa_falhou(&capaFalhas' "$REPO/ps4/SDL2/main.cpp" && grep -qF 'n = lume_7z_all(path, dir, &op' "$REPO/ps4/SDL2/main.cpp" && ok "capas da Loja e ROM em .7z" || falha "capas/7z: $O"
else
    echo "aviso: sem compilador C++, teste das capas pulado"
fi

# --- lista nova aparece sozinha, sem reabrir o app; jogo de 50 Hz em silêncio na velocidade certa ---
if command -v cc >/dev/null 2>&1; then
    c++ -x c++ -I "$REPO/ps4/SDL2" -o "$T/lista" "$REPO/linux/tests/lista/teste-lista.c" || falha "teste-lista não compilou"
    O=$("$T/lista")
    [ "$O" = "abrindo=1 mexendo=0 nada=0 ocupado=0 menu=1 navegando=0" ] && grep -q 'lume_lista_trocar_agora(listaPronta' "$REPO/ps4/SDL2/main.cpp" \
        && grep -q 'SDL_CreateThread(listaVigia' "$REPO/ps4/SDL2/main.cpp" && ok "lista nova aparece sozinha" || falha "lista do dono: $O"
    cc -I "$REPO/ps4/SDL2" -o "$T/ritmo" "$REPO/linux/tests/ritmo/teste-ritmo.c" || falha "teste-ritmo não compilou"
    O=$("$T/ritmo")
    [ "$O" = "mudo=1 travou=1 amiga=0" ] && grep -q 'lume_ritmo_espera(&next' "$REPO/ps4/SDL2/lume_retro.cpp" \
        && ok "jogo de 50 Hz em silêncio na velocidade certa" || falha "ritmo: $O"
fi

# --- placa de rede que some depois de reiniciar (lume-rede): /sys inventado ---
if [ "$(uname -s)" = Linux ]; then
    rede() { # $1 = pasta do teste
        LUME_SYS="$1" LUME_REDE_DADOS="$1" LUME_REDE_PROCURA=1 LUME_REDE_ESPERA=1 LUME_ETHTOOL="$1/ethtool" LUME_REBOOT="$1/reiniciar" sh "$LX/overlay/usr/bin/lume-rede"
    }
    redesys() { # $1 = pasta, $2 = sinal (0/1) ou "sumida"
        R="$1"; mkdir -p "$R/kernel/reboot" "$R/class/net/lo" "$R/class/net/wlan0/wireless" "$R/bus/r8169" "$R/pci/0000:03:00.0" "$R/pci/0000:04:00.0"
        echo 772 > "$R/class/net/lo/type"; echo 1 > "$R/class/net/wlan0/type"; ln -s "$R/pci/0000:04:00.0" "$R/class/net/wlan0/device"
        printf '#!/bin/sh\necho "$@" >> "%s/ethtool.txt"\n' "$R" > "$R/ethtool"; printf '#!/bin/sh\necho x >> "%s/reinicios.txt"\n' "$R" > "$R/reiniciar"; chmod +x "$R/ethtool" "$R/reiniciar"
        [ "$2" = sumida ] && return
        mkdir -p "$R/class/net/enp3s0"; echo 1 > "$R/class/net/enp3s0/type"; echo "$2" > "$R/class/net/enp3s0/carrier"
        ln -s "$R/pci/0000:03:00.0" "$R/class/net/enp3s0/device"; ln -s "$R/bus/r8169" "$R/pci/0000:03:00.0/driver"
    }
    R="$T/rede1"; redesys "$R" 1; rede "$R"; S=$?
    [ $S = 0 ] && [ "$(cat "$R/ethtool.txt")" = "-s enp3s0 wol d" ] && [ "$(cat "$R/kernel/reboot/type")" = pci ] && [ "$(cat "$R/kernel/reboot/mode")" = cold ] && [ ! -e "$R/bus/r8169/unbind" ] && [ ! -e "$R/reinicios.txt" ] \
        && ok "rede com sinal: reinício completo e Wake-on-LAN desligado" || falha "rede com sinal: saída $S"
    R="$T/rede0"; redesys "$R" 0; rede "$R"; S=$?
    [ $S = 1 ] && [ "$(cat "$R/bus/r8169/unbind")" = 0000:03:00.0 ] && [ "$(cat "$R/bus/r8169/bind")" = 0000:03:00.0 ] && [ ! -e "$R/reinicios.txt" ] && grep -q 'continua sem sinal' "$R/lume-rede.log" \
        && ok "rede sem sinal: recarrega o driver e anota, sem reiniciar" || falha "rede sem sinal: saída $S"
    # PC que nunca teve placa com fio não reinicia; o que já teve reinicia 2 vezes e para
    R="$T/redesem"; redesys "$R" sumida; rede "$R"; [ ! -e "$R/reinicios.txt" ] && ok "PC sem placa com fio: não reinicia" || falha "PC sem placa com fio reiniciou"
    echo 0 > "$R/lume-rede.placa"; rede "$R"; rede "$R"; rede "$R"; rede "$R"
    [ "$(grep -c x "$R/reinicios.txt")" = 2 ] && grep -q 'continua sumida' "$R/lume-rede.log" && ok "placa sumida: reinicia sozinho, no máximo 2 vezes" || falha "placa sumida: reinícios errados"
fi
tem "BR2_PACKAGE_ETHTOOL=y" && grep -q 'S46lume-rede' "$LX/post-build.sh" && grep -q 'usr/bin/lume-rede' "$LX/post-build.sh" && ok "lume-rede entra na imagem" || falha "lume-rede fora da imagem"

# --- controles sem fio: lume-parear-controle com um Bluetooth de mentira ---
if [ "$(uname -s)" = Linux ]; then
    sh "$REPO/linux/tests/controles/teste-controles.sh" "$T/controles" > "$T/controles.txt" 2>&1
    cmp -s "$T/controles.txt" "$REPO/linux/tests/controles/esperado.txt" && ok "controles sem fio: pareia, refaz a conexão pela metade e reconhece o que voltou" || { falha "lume-parear-controle diferente do esperado:"; diff "$REPO/linux/tests/controles/esperado.txt" "$T/controles.txt"; }
fi

mkdir -p "$T/ant/rede/wlan0" "$T/ant/rede/wlan1" "$T/ant/rede/eth0" "$T/ant/bin"; echo 0x1002 > "$T/ant/rede/wlan0/flags"; echo 0x1003 > "$T/ant/rede/wlan1/flags"; echo 0x1002 > "$T/ant/rede/eth0/flags"
printf '#!/bin/sh\necho "$*" >> "%s"\n' "$T/ant/pedidos" > "$T/ant/bin/ip"; chmod +x "$T/ant/bin/ip"
PATH="$T/ant/bin:$PATH" LUME_REDE_DIR="$T/ant/rede" sh "$LX/overlay/etc/init.d/S41lume-bluetooth" antena
[ "$(cat "$T/ant/pedidos" 2>/dev/null)" = "link set wlan0 up" ] && ok "Bluetooth: liga só a interface do Wi-Fi que está desligada" || falha "antena do Bluetooth: $(cat "$T/ant/pedidos" 2>/dev/null)"

if command -v cc >/dev/null 2>&1; then
    cc -Wall -I "$REPO/linux/app/compat" -o "$T/principal" "$REPO/linux/tests/jogadores/teste-principal.c" || falha "teste-principal não compilou"
    O=$("$T/principal"); [ "$O" = "....>....:0 A...>A...:0 AB..>AB..:0 .B..>B...:1 .BC.>B.C.:1 ...D>D...:3 A.C.>A.C.:0 " ] && grep -qF 'lume_linux_principal((void**)ctl' "$REPO/linux/app/compat/orbis_linux.cpp" \
        && ok "controle principal: se o 1 sai, outro assume" || falha "controle principal: $O"
fi

# --- montagem rápida: só o emulador que mudou é compilado de novo ---
if [ "$(uname -s)" = Linux ]; then
    O=$(sh "$REPO/linux/tests/pecas/teste-pecas.sh" "$T/pecas" 2>&1 | tr '\n' ' ')
    [ "$O" = "[aa bb cc-dd] [] [bb] [cc-dd] [] [aa bb cc-dd] [aa bb cc-dd] [aa] guardados: 3 " ] \
        && ok "montagem rápida: só o emulador que mudou é refeito" || falha "montagem rápida: $O"
fi

# --- dois controles de Bluetooth: a placa responde com o número da conexão errada (a função de antes e a de depois saem do patch) ---
if command -v cc >/dev/null 2>&1; then
    PK="$REPO/linux/buildroot/patches/linux/0001-bluetooth-dois-controles-rtl8822be.patch"
    for v in antes depois; do
        if [ $v = antes ]; then tira='+'; poe='-'; else tira='-'; poe='+'; fi
        awk -v tira="$tira" -v poe="$poe" '/^@@/ { c = 1; next } !c { next }
            { k = substr($0, 1, 1); l = substr($0, 2) } k == tira { next }
            l ~ /^static u8 hci_cc_read_enc_key_size/ { f = 1 } f { print l } f && l == "}" { exit }' "$PK" > "$T/chave-$v.h"
        cc -Wall -DFUNCAO="\"$T/chave-$v.h\"" -o "$T/chave-$v" "$REPO/linux/tests/bluetooth/teste-chave.c" || falha "teste-chave ($v) não compilou"
    done
    A=$("$T/chave-antes"); O=$("$T/chave-depois")
    [ "$A" = "1:16,0 2:0,16 1:16,0 1:0,0 1:16,0 0:0,0 " ] || falha "dois controles: o teste não repete o defeito: $A"
    [ "$O" = "1:16,0 2:0,16 2:0,16 2:0,0 1:16,0 2:0,16 " ] && grep -q 'BR2_LINUX_KERNEL_PATCH.*patches/linux' "$REPO/linux/buildroot/prepare-defconfig.sh" \
        && ok "dois controles de Bluetooth: a resposta errada da placa não trava o segundo" || falha "dois controles: $O"
fi

# --- projetor em VGA por adaptador: 800x600 sai com o sincronismo do padrão (senão ele corta a imagem) ---
if command -v c++ >/dev/null 2>&1; then
    c++ -O1 -g -fsanitize=undefined -std=gnu++17 -fno-exceptions -o "$T/modo" "$REPO/linux/tests/tela/teste-modo.cpp" "$REPO/linux/app/compat/lume_modo.cpp" || falha "teste-modo não compilou"
    O=$("$T/modo" 2>&1 >/dev/null); [ "$O" = "1:5 0:5 0:a 0:5 0:3 -1:1:a" ] && grep -q 'compat/lume_modo.o' "$REPO/linux/app/Makefile" \
        && ok "800x600: sincronismo no padrão, os outros modos não mudam" || falha "800x600: sinal errado: $O"
fi

# --- Wi-Fi: o lume-wifi com um connman de mentira, o que entra na imagem e o menu em 4:3 com a janela do Wi-Fi ---
if [ "$(uname -s)" = Linux ]; then
    sh "$REPO/linux/tests/wifi/teste-wifi.sh" "$T/wifi" > "$T/wifi.txt" 2>&1
    cmp -s "$T/wifi.txt" "$REPO/linux/tests/wifi/esperado.txt" && ok "Wi-Fi: lista, conecta, recusa senha errada e esquece" || { falha "lume-wifi diferente do esperado:"; diff "$REPO/linux/tests/wifi/esperado.txt" "$T/wifi.txt"; }
fi
tem "BR2_PACKAGE_WPA_SUPPLICANT_EAP=y" && tem "BR2_PACKAGE_CONNMAN_WIFI=y" && tem "BR2_PACKAGE_CONNMAN_CLIENT=y" && tem "BR2_PACKAGE_WPA_SUPPLICANT_DBUS=y" && grep -q 'usr/bin/lume-wifi' "$LX/post-build.sh" \
    && ok "Wi-Fi entra na imagem (com o EAP que o connman exige)" || falha "Wi-Fi: falta algo na imagem"
if command -v c++ >/dev/null 2>&1; then
    c++ -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=undefined -std=gnu++17 -fno-exceptions -DLUME_LINUX -w -I "$REPO/ps4/SDL2" -o "$T/4x3" "$REPO/linux/tests/tela/teste-4x3.cpp" "$REPO/ps4/SDL2/lume_core.cpp" "$REPO/linux/tests/iptv/iptv-falso.cpp" || falha "teste-4x3 não compilou"
    ASAN_OPTIONS=detect_leaks=0 "$T/4x3" > "$T/4x3.txt" 2>&1
    cmp -s "$T/4x3.txt" "$REPO/linux/tests/tela/esperado-4x3.txt" && ok "menu em 4:3, janelas do Wi-Fi e dos controles" || { falha "menu em 4:3 ou janela do Wi-Fi ou dos controles:"; diff "$REPO/linux/tests/tela/esperado-4x3.txt" "$T/4x3.txt" | head -n 30; }
fi

# --- controle pela rede (lume-botao) ---
if command -v cc >/dev/null 2>&1; then
    cc -I "$REPO/linux/app/compat" -o "$T/remoto" "$REPO/linux/tests/remoto/teste-remoto.c" || falha "teste-remoto não compilou"
    O=$(cd "$T" && ./remoto)
    [ "$O" = "001 1 1 1 1 1 1" ] && ok "lume-botao: botões certos, também nos controles simulados" || falha "lume-botao: botões errados: $O"
else
    echo "aviso: sem compilador C, teste do controle pela rede pulado"
fi

# --- acesso remoto: o programa do Bartop e o do computador (desktop/bartop.js) conversando de verdade ---
if command -v c++ >/dev/null 2>&1; then
    c++ -O1 -std=gnu++17 -fno-exceptions -DLUME_LINUX -w -I "$REPO/ps4/SDL2" -o "$T/janela" "$REPO/linux/tests/remoto/teste-janela.cpp" "$REPO/ps4/SDL2/lume_core.cpp" "$REPO/linux/tests/iptv/iptv-falso.cpp" || falha "teste da janela Autorizar não compilou"
    O=$("$T/janela"); [ "$O" = "8 7 8 0 1" ] && ok "acesso remoto: a TV só autoriza quem for escolhido de propósito" || falha "janela Autorizar: $O"
fi
if [ "${LUME_TESTE_GL:-}" = 1 ]; then   # linux-app.yml: tem BearSSL, libjpeg e node
    mkdir -p "$T/acesso"
    c++ -O1 -g -fsanitize=address,undefined -std=gnu++17 -w -I "$REPO/linux/app/compat" -o "$T/acesso/servidor" "$REPO/linux/tests/remoto/servidor.cpp" "$REPO/linux/app/compat/lume_remoto.cpp"         -lbearssl $(pkg-config --cflags --libs libjpeg) -lpthread || falha "acesso remoto não compilou"
    node "$REPO/linux/tests/remoto/interop.js" "$T/acesso/servidor" "$T/acesso" && ok "acesso remoto: autorizar, imagem, som, controle, intruso e desligar" || falha "acesso remoto"
fi
# a ajuda das Configurações tem uma linha só na TV: acima de 115 letras ela aparece cortada
L=$(LC_ALL=C.UTF-8 awk -F'", "' '/{"(som|tela_res|tela_formato|remoto)", "/ { split($3, p, "\""); n++; if (length(p[1]) > 115) ruim = ruim " " $1 } END { print n ruim }' "$REPO/ps4/SDL2/lume_core.cpp")
[ "$L" = 4 ] && ok "Configurações do Bartop: ajuda cabe na linha" || falha "ajuda comprida demais nas Configurações: $L"
grep -q 'lume_linux_foto_pedida() || lume_remoto_pede_quadro()' "$REPO/ps4/SDL2/main.cpp" && grep -A6 'static void fotoMenu()' "$REPO/ps4/SDL2/lume_pausa.h" | grep -q 'lume_remoto_pede_quadro()'     && ok "acesso remoto: a imagem aparece ao conectar, mesmo com a tela parada" || falha "acesso remoto: tela parada não é enviada ao conectar"
tem "BR2_PACKAGE_JPEG_TURBO=y" && ok "libjpeg-turbo na imagem" || falha "defconfig sem libjpeg-turbo"

# --- placa de vídeo (OpenGL ES) para os emuladores que desenham com ela (N64) ---
# Roda com LUME_TESTE_GL=1 (linux-app.yml, que instala o Mesa por software); sem isso, só as checagens do código.
grep -q 'case RETRO_ENVIRONMENT_SET_HW_RENDER: return lume_gl_aceitar(' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q 'data = lume_gl_ler(&w, &h, &pitch);' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && grep -q 'lume_gl_thread_inicio(av.geometry.max_width, av.geometry.max_height)' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q 'lume_gl_antes_de_fechar();' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && ok "Lume empresta a placa de vídeo ao emulador (SET_HW_RENDER)" || falha "lume_retro.cpp sem a placa de vídeo para os emuladores"
grep -q '"n64|v64|z64|zip", K_MUPEN' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q '{"Mupen64Plus-Next", "mupen64plus_next", "mupen64plus_next"}' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && tem "BR2_PACKAGE_LUME_CORE_MUPEN64PLUS_NEXT=y" && grep -q 'FORCE_GLES3=1' "$EXT/package/lume-core-mupen64plus-next/lume-core-mupen64plus-next.mk" \
    && ok "Nintendo 64 (Mupen64Plus-Next em OpenGL ES 3) na imagem" || falha "Nintendo 64 fora do Lume ou da imagem"
grep -q '{"ps2", .*K_PLAY, .*EXPERIMENTAL' "$REPO/ps4/SDL2/lume_retro.cpp" && grep -q '{"Play!", "play", "play"}' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && tem "BR2_PACKAGE_LUME_CORE_PLAY=y" && grep -q 'USE_GLES=ON' "$EXT/package/lume-core-play/lume-core-play.mk" \
    && ok "PlayStation 2 (Play!, experimental) na imagem" || falha "PlayStation 2 fora do Lume ou da imagem"
if command -v cc >/dev/null 2>&1 && [ "${LUME_TESTE_GL:-0}" = 1 ]; then
    if cc -I "$REPO/linux/app/compat" -I "$REPO/ps4/vendor/cores/include" -o "$T/gl" "$REPO/linux/tests/gl/teste-gl.c" -ldl -lpthread; then
        O=$(LIBGL_ALWAYS_SOFTWARE=1 "$T/gl" 2>&1 | grep -v '^\[gl\]' | tr '\n' ' ')
        [ "$O" = "opengl_pc=0 aceitou=1 callbacks=1 tela_no_jogo=1 thread=1 resets=1 comeca=FF000000 quadro=16x8 pitch=64 cima=FF204080 baixo=FFFF0000 destroys=1 ativo=0 tela_depois=1 " ] \
            && ok "placa de vídeo: quadro certo (cores, de cima para baixo, começa preto) e a tela do Lume volta" || falha "placa de vídeo: $O"
    else falha "teste-gl não compilou"; fi
    # a placa amplia a imagem de todos os emuladores (tela virtual, Mesa por software)
    if cc -I "$REPO/linux/app/compat" -I "$REPO/ps4/SDL2" -o "$T/gpu" "$REPO/linux/tests/gpu/teste-gpu.c" $(pkg-config --cflags --libs sdl2); then
        O=$(LIBGL_ALWAYS_SOFTWARE=1 SDL_VIDEODRIVER=x11 xvfb-run -a -s "-screen 0 640x480x24" "$T/gpu" 2>&1 | tr '\n' ' ')
        [ "$O" = "168,0,1024x768 200,24,960x720 0,0,1360x768 0,33,800x533 168,0,1024x768 320,60,1280x960 0,0,800x600 nitida=1 cores=1 faixas=1 suave=1 mistura=1 nitida_suave=1 cores=1 quebrada=1 cores=1 emenda=1 linhas=1 clara=1 escura=1 aviso=1 meio=1 cheio=1 nada=1 menu=1 " ] \
            && grep -q 'if (presentGpu(idx)) return;' "$REPO/ps4/SDL2/lume_retro.cpp" && ok "a placa de vídeo amplia a imagem dos emuladores" || falha "ampliação na placa: $O"
    else falha "teste-gpu não compilou"; fi
else
    echo "aviso: sem LUME_TESTE_GL=1 (Mesa), teste da placa de vídeo pulado"
fi

# --- disco: imagem gravada direto no SSD (1 GB) cresce para o disco inteiro; já cheio, não mexe ---
CD="$REPO/linux/buildroot/overlay/usr/bin/lume-crescer-disco"
if [ "$(uname -s)" = Linux ]; then
    S="$T/sys"; mkdir -p "$S/devices/pci0/sda/sda1" "$S/class/block"
    ln -s ../../devices/pci0/sda "$S/class/block/sda"; ln -s ../../devices/pci0/sda/sda1 "$S/class/block/sda1"
    echo 8:0 > "$S/devices/pci0/sda/dev"; echo 234441648 > "$S/devices/pci0/sda/size"
    echo 8:1 > "$S/devices/pci0/sda/sda1/dev"; echo 1 > "$S/devices/pci0/sda/sda1/partition"
    echo 310 > "$S/devices/pci0/sda/sda1/start"; echo 2097152 > "$S/devices/pci0/sda/sda1/size"
    P=$(LUME_SYS="$S" LUME_RAIZ_DEV=8:1 sh "$CD" --plano)
    case "$P" in *"/dev/sda1: 1024 MB"*"aumentar e reiniciar"*) ok "disco: SSD com 1 GB usado vai crescer";; *) falha "disco: plano inesperado: $P";; esac
    echo 234441338 > "$S/devices/pci0/sda/sda1/size"
    P=$(LUME_SYS="$S" LUME_RAIZ_DEV=8:1 sh "$CD" --plano)
    case "$P" in *"já ocupa o disco"*) ok "disco: partição já do tamanho do SSD não é mexida";; *) falha "disco: plano inesperado (cheio): $P";; esac
    P=$(LUME_SYS="$S" LUME_RAIZ_DEV=0:22 sh "$CD" --plano)
    case "$P" in *"não é partição"*) ok "disco: raiz fora de disco (pendrive em RAM etc.) não faz nada";; *) falha "disco: plano inesperado (sem disco): $P";; esac
else
    echo "aviso: fora do Linux, teste do disco pulado"
fi
grep -q 'BR2_PACKAGE_E2FSPROGS_RESIZE2FS' "$REPO/linux/buildroot/prepare-defconfig.sh" && ok "resize2fs entra no sistema" || falha "sem resize2fs no defconfig"

# --- atualização por cima: o sistema novo entra e /data, rede, som e acesso ficam ---
AS="$REPO/linux/buildroot/overlay/usr/bin/lume-atualizar-sistema"
if command -v xz >/dev/null 2>&1; then
    N="$T/novo"; R="$T/raiz"
    mkdir -p "$N/app0" "$N/data" "$N/var/lib/connman" "$N/root/.ssh" "$N/etc"
    echo novo > "$N/app0/lume"; echo vazio > "$N/data/settings.txt"; echo dhcp > "$N/var/lib/connman/settings"
    echo chave-imagem > "$N/root/.ssh/authorized_keys"; echo p2 > "$N/etc/lume-audio"; echo novo > "$N/etc/os-release"
    (cd "$N" && tar -cf - .) | xz -c > "$T/lume-sistema.tar.xz"
    mkdir -p "$R/app0" "$R/data" "$R/var/lib/connman" "$R/root/.ssh" "$R/etc"
    echo velho > "$R/app0/lume"; echo som=1 > "$R/data/settings.txt"; echo ip-fixo > "$R/var/lib/connman/settings"
    echo chave-minha > "$R/root/.ssh/authorized_keys"; echo hdmi > "$R/etc/lume-audio"; echo velho > "$R/etc/os-release"
    LUME_RAIZ="$R" LUME_SEM_PARAR=1 sh "$AS" "$T/lume-sistema.tar.xz" >/dev/null || falha "lume-atualizar-sistema falhou"
    [ "$(cat "$R/app0/lume")" = novo ] && [ "$(cat "$R/etc/os-release")" = novo ] && ok "atualizar: Lume e sistema novos" || falha "atualizar: sistema não foi trocado"
    [ "$(cat "$R/data/settings.txt")" = som=1 ] && [ "$(cat "$R/var/lib/connman/settings")" = ip-fixo ] \
        && [ "$(cat "$R/root/.ssh/authorized_keys")" = chave-minha ] && [ "$(cat "$R/etc/lume-audio")" = hdmi ] \
        && ok "atualizar: /data, IP fixo, acesso SSH e som ficaram" || falha "atualizar: apagou algo da pessoa"
else
    echo "aviso: sem xz, teste da atualização pulado"
fi

# --- Modo TV: painel do Spotify (OPTIONS + SHARE, o jogo segue), lume-spotify, som misturado, lume-tv e o controle no navegador ---
if [ "$(uname -s)" = Linux ] && command -v c++ >/dev/null 2>&1; then
    mkdir -p "$T/spotify"
    c++ -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=undefined -std=gnu++17 -fno-exceptions -I "$REPO/linux/app/compat" -o "$T/spotify/painel" \
        "$REPO/linux/tests/spotify/teste-painel.cpp" "$REPO/linux/tests/spotify/web-falso.cpp" "$REPO/linux/app/compat/lume_spotify.cpp" -lpthread || falha "teste do painel do Spotify não compilou"
    if ASAN_OPTIONS=detect_leaks=0 "$T/spotify/painel" "$T/spotify" > "$T/spotify.txt" 2>&1; then ok "painel do Spotify: OPTIONS + SHARE abrem e escondem, ponteiro, clique, teclado e o navegador sem janela"
    else falha "painel do Spotify:"; grep -v '^ok' "$T/spotify.txt"; fi
    if sh "$REPO/linux/tests/spotify/teste-scripts.sh" > "$T/spotify-scripts.txt" 2>&1; then ok "lume-spotify (MPRIS), som misturado só com o Spotify ligado, lume-tv e S95lume"
    else falha "scripts do Modo TV:"; grep -v '^ok' "$T/spotify-scripts.txt"; fi
    cc -Wall -I "$REPO/linux/tools" -o "$T/mapa" "$REPO/linux/tests/tv/teste-mapa.c" || falha "teste do controle do Modo TV não compilou"
    if "$T/mapa" > "$T/mapa.txt" 2>&1; then ok "Modo TV: o controle vira mouse e teclado; PS ou Select + Start voltam ao Lume"
    else falha "controle do Modo TV:"; grep -v '^ok' "$T/mapa.txt"; fi
fi
# SSH: se o dropbear cair (aconteceu na 1.2.4), a tela de diagnóstico liga de novo e guarda o motivo
grep -q 'pidof dropbear' "$REPO/linux/buildroot/overlay/etc/init.d/S99lume-diag" && grep -q 'S50dropbear start' "$REPO/linux/buildroot/overlay/etc/init.d/S99lume-diag" \
    && ok "SSH volta sozinho se o dropbear parar" || falha "S99lume-diag não vigia o SSH"
grep -q 'compat/lume_spotify.o' "$REPO/linux/app/Makefile" && grep -q 'lume-tv-controle' "$REPO/linux/app/Makefile" && grep -q 'spotPasso()' "$REPO/ps4/SDL2/lume_retro.cpp" \
    && ok "painel do Spotify e controle do Modo TV entram no Lume" || falha "Modo TV fora do Lume"

echo
if [ "$FALHAS" -eq 0 ]; then echo "TODOS OS TESTES PASSARAM"; else echo "$FALHAS FALHA(S)"; exit 1; fi
