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
tem 'BR2_TARGET_ROOTFS_EXT2_SIZE="200M"' && ok "raiz de 200M" || falha "tamanho da raiz"
tem 'BR2_PACKAGE_ALSA_UTILS_SPEAKER_TEST=y' && ok "speaker-test ligado (teste de som)" || falha "speaker-test deveria estar ligado"
tem 'BR2_PACKAGE_DROPBEAR=y' && ok "dropbear ligado (trocou o 'is not set')" || falha "dropbear deveria estar ligado"
nao_tem '^# BR2_PACKAGE_DROPBEAR is not set' && ok "sem linha 'is not set' do dropbear" || falha "sobrou 'is not set' do dropbear"
nao_tem 'IWLWIFI' && ok "firmware de Wi-Fi removido" || falha "firmware de Wi-Fi deveria sair"
tem 'BR2_PACKAGE_LINUX_FIRMWARE_RTL_8169=y' && ok "firmware da placa de rede mantido" || falha "firmware RTL_8169 deveria ficar"
tem "BR2_ROOTFS_OVERLAY=\"$LX/overlay\"" && ok "overlay apontando para o repositorio" || falha "overlay"
tem "BR2_ROOTFS_POST_BUILD_SCRIPT=\"$LX/post-build.sh\"" && ok "post-build do repositorio" || falha "post-build"
tem "BR2_ROOTFS_POST_SCRIPT_ARGS=\"-c $LX/genimage.cfg\"" && ok "genimage do repositorio" || falha "genimage"
tem "BR2_LINUX_KERNEL_CONFIG_FRAGMENT_FILES=\"$LX/linux.fragment\"" && ok "fragmento do kernel" || falha "fragmento do kernel"

# --- o boot acha a raiz pelo PARTUUID: grub.cfg e genimage.cfg têm que concordar ---
SIG=$(sed -n 's/^[[:space:]]*disk-signature = 0x\([0-9a-fA-F]\{8\}\).*/\1/p' "$LX/genimage.cfg" | tr 'A-F' 'a-f')
[ -n "$SIG" ] || falha "genimage.cfg sem disk-signature"
grep -q "root=PARTUUID=$SIG-01" "$LX/grub.cfg" && ok "grub.cfg usa PARTUUID=$SIG-01" || falha "grub.cfg nao usa root=PARTUUID=$SIG-01 (assinatura do genimage.cfg)"
grep -q 'root=/dev/sd' "$LX/grub.cfg" && falha "grub.cfg nao pode usar /dev/sdX (com o SSD ligado o pendrive deixa de ser sda)" || ok "grub.cfg sem /dev/sdX"

# --- acesso remoto: só chave, nunca senha nem chave privada no repositório ---
grep -q '^ssh-ed25519 ' "$LX/overlay/root/.ssh/authorized_keys" && ok "authorized_keys com chave publica ed25519" || falha "authorized_keys sem chave ed25519"
grep -q 'DROPBEAR_ARGS="[^"]*-s' "$LX/overlay/etc/default/dropbear" && ok "dropbear sem senha (-s)" || falha "dropbear deveria usar -s"
if grep -rlE -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' --exclude-dir=tests "$REPO/linux" >/dev/null 2>&1; then falha "ha chave privada dentro de linux/"; else ok "nenhuma chave privada em linux/"; fi

# --- sintaxe dos scripts ---
for f in "$LX/prepare-defconfig.sh" "$LX/post-build.sh" "$LX/overlay/etc/init.d/S99lume-diag" "$LX/overlay/usr/bin/lume-diag-report"; do
    sh -n "$f" && ok "sintaxe: ${f#$REPO/}" || falha "sintaxe: ${f#$REPO/}"
done

# --- o fragmento do kernel traz o que a tela e os controles precisam ---
for s in CONFIG_FRAMEBUFFER_CONSOLE=y CONFIG_DRM_FBDEV_EMULATION=y CONFIG_HID_SONY=m CONFIG_HID_PLAYSTATION=m CONFIG_LEDS_CLASS_MULTICOLOR=y CONFIG_BT_HCIBTUSB=m CONFIG_SATA_AHCI=y CONFIG_DRM_NOUVEAU=m CONFIG_SND_HDA_CODEC_REALTEK=m; do
    grep -qxF "$s" "$LX/linux.fragment" && ok "kernel: $s" || falha "linux.fragment sem $s"
done

echo
if [ "$FALHAS" -eq 0 ]; then echo "TODOS OS TESTES PASSARAM"; else echo "$FALHAS FALHA(S)"; exit 1; fi
