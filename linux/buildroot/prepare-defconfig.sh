#!/bin/sh
# Monta a defconfig do Lume Linux a partir da defconfig oficial do Buildroot para PC com BIOS.
# Uso: prepare-defconfig.sh <pasta-do-buildroot> <pasta-do-repositorio> <arquivo-de-saida>
#
# Cada chave sai exatamente uma vez: as que a base já tinha são removidas antes de gravar a nossa.
set -eu

BR=${1:?pasta do buildroot}
REPO=${2:?pasta do repositorio}
OUT=${3:?arquivo de saida}

BASE="$BR/configs/pc_x86_64_bios_defconfig"
LX="$REPO/linux/buildroot"
[ -f "$BASE" ] || { echo "defconfig base nao encontrada: $BASE" >&2; exit 1; }

cp "$BASE" "$OUT"

delcfg() {
    grep -v "^$1=" "$OUT" | grep -v "^# $1 is not set" > "$OUT.tmp" || true
    mv "$OUT.tmp" "$OUT"
}
setcfg() {
    key=$1
    shift
    delcfg "$key"
    printf '%s=%s\n' "$key" "$*" >> "$OUT"
}

# Sistema
setcfg BR2_TARGET_GENERIC_HOSTNAME '"lume-diag"'
setcfg BR2_TARGET_GENERIC_ISSUE '"Lume - imagem de diagnostico"'
# A tela 1 (VGA) fica para o painel do Lume; o login de emergencia fica na tela 3 (Alt+F3).
setcfg BR2_TARGET_GENERIC_GETTY_PORT '"tty3"'
setcfg BR2_TARGET_ROOTFS_EXT2_SIZE '"200M"'

# Nossos arquivos
setcfg BR2_ROOTFS_OVERLAY "\"$LX/overlay\""
setcfg BR2_ROOTFS_POST_BUILD_SCRIPT "\"$LX/post-build.sh\""
setcfg BR2_ROOTFS_POST_SCRIPT_ARGS "\"-c $LX/genimage.cfg\""
setcfg BR2_LINUX_KERNEL_CONFIG_FRAGMENT_FILES "\"$LX/linux.fragment\""

# O mini PC nao tem Wi-Fi: tira o firmware de Wi-Fi da base (so fica o da placa de rede Realtek).
for k in \
    BR2_PACKAGE_LINUX_FIRMWARE_ATHEROS_9170 BR2_PACKAGE_LINUX_FIRMWARE_ATHEROS_9271 \
    BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_3160 BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_3168 \
    BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_5000 BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_6000G2A \
    BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_6000G2B BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_7260 \
    BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_7265D BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_8000C \
    BR2_PACKAGE_LINUX_FIRMWARE_IWLWIFI_8265 BR2_PACKAGE_LINUX_FIRMWARE_RALINK_RT73 \
    BR2_PACKAGE_LINUX_FIRMWARE_RALINK_RT2XX BR2_PACKAGE_LINUX_FIRMWARE_RTL_81XX \
    BR2_PACKAGE_LINUX_FIRMWARE_RTL_87XX BR2_PACKAGE_LINUX_FIRMWARE_RTL_88XX
do
    delcfg "$k"
done

# Acesso remoto e ferramentas de diagnostico
for k in \
    BR2_PACKAGE_DROPBEAR \
    BR2_PACKAGE_PCIUTILS BR2_PACKAGE_USBUTILS BR2_PACKAGE_EVTEST \
    BR2_PACKAGE_ALSA_UTILS BR2_PACKAGE_ALSA_UTILS_APLAY BR2_PACKAGE_ALSA_UTILS_AMIXER BR2_PACKAGE_ALSA_UTILS_SPEAKER_TEST \
    BR2_PACKAGE_HTOP BR2_PACKAGE_STRESS_NG BR2_PACKAGE_FBSET BR2_PACKAGE_LM_SENSORS \
    BR2_PACKAGE_LIBDRM BR2_PACKAGE_LIBDRM_INSTALL_TESTS
do
    setcfg "$k" y
done
