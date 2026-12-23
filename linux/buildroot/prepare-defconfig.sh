#!/bin/sh
# Monta a defconfig do Lume Linux a partir da defconfig oficial do Buildroot para PC com BIOS.
# Uso: prepare-defconfig.sh <pasta-do-buildroot> <pasta-do-repositorio> <arquivo-de-saida>
# LUME_DIAG_SSH=1: imagem de DIAGNÓSTICO, com a chave de SSH de manutenção (linux/buildroot/diag). Sem isso (o padrão,
# e o único que pode ser publicado) a imagem não traz chave nenhuma.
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
# (tamanho do disco: ver a parte do Lume, no fim)

# Nossos arquivos
SOBRE="$LX/overlay"
[ "${LUME_DIAG_SSH:-0}" = 1 ] && SOBRE="$SOBRE $LX/diag"
setcfg BR2_ROOTFS_OVERLAY "\"$SOBRE\""
setcfg BR2_ROOTFS_POST_BUILD_SCRIPT "\"$LX/post-build.sh\""
setcfg BR2_ROOTFS_POST_SCRIPT_ARGS "\"-c $LX/genimage.cfg\""
setcfg BR2_LINUX_KERNEL_CONFIG_FRAGMENT_FILES "\"$LX/linux.fragment\""
setcfg BR2_LINUX_KERNEL_PATCH "\"$LX/patches/linux/0001-bluetooth-dois-controles-rtl8822be.patch\""

# Tira da base o firmware das placas Wi-Fi que o Bartop não tem (o da RTL8822BE entra no fim).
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
    BR2_PACKAGE_DROPBEAR BR2_PACKAGE_ETHTOOL \
    BR2_PACKAGE_PCIUTILS BR2_PACKAGE_USBUTILS BR2_PACKAGE_EVTEST \
    BR2_PACKAGE_ALSA_UTILS BR2_PACKAGE_ALSA_UTILS_APLAY BR2_PACKAGE_ALSA_UTILS_AMIXER BR2_PACKAGE_ALSA_UTILS_SPEAKER_TEST \
    BR2_PACKAGE_HTOP BR2_PACKAGE_STRESS_NG BR2_PACKAGE_FBSET BR2_PACKAGE_LM_SENSORS \
    BR2_PACKAGE_LIBDRM BR2_PACKAGE_LIBDRM_INSTALL_TESTS
do
    setcfg "$k" y
done

# ---- Lume (linux/app) e os emuladores ------------------------------------------------------------
# Processador do Bartop (Pentium G2030): x86-64-v2 (SSE4.2), sem AVX. O mini PC Atom (sem SSE4) não
# roda mais esta imagem.
setcfg BR2_x86_x86_64_v2 y
# glibc e C++: o Lume e os cores usam C++ e threads
setcfg BR2_TOOLCHAIN_BUILDROOT_GLIBC y
setcfg BR2_TOOLCHAIN_BUILDROOT_CXX y
# Espaço para o Lume, os cores, o pacote de capas e os primeiros jogos (/data fica no mesmo disco)
setcfg BR2_TARGET_ROOTFS_EXT2_SIZE '"2304M"'
# O sistema também sai em .tar (com dono e permissões certos): atualiza o Bartop sem apagar o /data
# (linux/buildroot/overlay/usr/bin/lume-atualizar-sistema)
setcfg BR2_TARGET_ROOTFS_TAR y
# Vídeo: SDL2 desenhando direto na tela (KMS/DRM), com o Mesa da GeForce (nouveau)
for k in \
    BR2_PACKAGE_MESA3D BR2_PACKAGE_MESA3D_GALLIUM_DRIVER_NOUVEAU \
    BR2_PACKAGE_MESA3D_OPENGL_EGL BR2_PACKAGE_MESA3D_OPENGL_ES BR2_PACKAGE_MESA3D_GBM \
    BR2_PACKAGE_SDL2 BR2_PACKAGE_SDL2_KMSDRM BR2_PACKAGE_SDL2_OPENGLES \
    BR2_PACKAGE_ALSA_LIB \
    BR2_PACKAGE_OPENSSL BR2_PACKAGE_LIBCURL BR2_PACKAGE_LIBCURL_OPENSSL BR2_PACKAGE_CA_CERTIFICATES \
    BR2_PACKAGE_BEARSSL BR2_PACKAGE_STB BR2_PACKAGE_JPEG BR2_PACKAGE_JPEG_TURBO \
    BR2_PACKAGE_LUME BR2_PACKAGE_LUME_CORE_PCSX_REARMED BR2_PACKAGE_LUME_CORE_SNES9X2010 BR2_PACKAGE_LUME_CORE_MUPEN64PLUS_NEXT BR2_PACKAGE_LUME_CORE_PLAY
do
    setcfg "$k" y
done
# Os outros emuladores: um pacote por linha de linux/cores/cores.tsv (gerados por linux/cores/gerar-pacotes.sh)
for arq in $(grep -v '^#' "$REPO/linux/cores/cores.tsv" | grep -v '^$' | cut -f1); do
    setcfg "BR2_PACKAGE_LUME_CORE_$(echo "$arq" | tr 'a-z' 'A-Z')" y
done
# Instalar no SSD (lume-instalar-ssd): sfdisk e mkfs.ext4; resize2fs para o disco crescer (lume-crescer-disco); o grub-install já vem da base (GRUB2_INSTALL_TOOLS)
for k in BR2_PACKAGE_UTIL_LINUX BR2_PACKAGE_UTIL_LINUX_BINARIES BR2_PACKAGE_E2FSPROGS BR2_PACKAGE_E2FSPROGS_RESIZE2FS BR2_TARGET_GRUB2_INSTALL_TOOLS; do
    setcfg "$k" y
done
# Wi-Fi pelo connman. O EAP é obrigatório: sem ele o wpa_supplicant responde "no memory" quando o connman pergunta os
# métodos (EapMethods) e o connman nunca usa a placa ("scan wifi: Not supported", medido no Bartop em 7/12/2026).
for k in BR2_PACKAGE_CONNMAN BR2_PACKAGE_CONNMAN_WIFI BR2_PACKAGE_CONNMAN_CLIENT \
    BR2_PACKAGE_WPA_SUPPLICANT BR2_PACKAGE_WPA_SUPPLICANT_NL80211 BR2_PACKAGE_WPA_SUPPLICANT_DBUS BR2_PACKAGE_WPA_SUPPLICANT_EAP; do
    setcfg "$k" y
done
# Wi-Fi e Bluetooth da RTL8822BE (firmware) e BlueZ com o pareamento do controle de PS3 (sixaxis)
for k in BR2_PACKAGE_LINUX_FIRMWARE_RTL_RTW88 BR2_PACKAGE_LINUX_FIRMWARE_RTL_88XX_BT \
    BR2_PACKAGE_BLUEZ5_UTILS BR2_PACKAGE_BLUEZ5_UTILS_CLIENT BR2_PACKAGE_BLUEZ5_UTILS_PLUGINS_HID BR2_PACKAGE_BLUEZ5_UTILS_PLUGINS_SIXAXIS; do
    setcfg "$k" y
done
# ---- Modo TV (Bartop como TV box) ----------------------------------------------------------------
# O que sai da defconfig por padrão (BR2_PACKAGE_FFMPEG_FFMPEG vale y se não for dito): "não está ligado".
unsetcfg() {
    delcfg "$1"
    printf '# %s is not set\n' "$1" >> "$OUT"
}
# Receptores e espelhamento (pacotes em linux/buildroot/external/package): spotifyd (Spotify Connect), uxplay (AirPlay do
# iPhone), scrcpy (Android) e o adb moderno do scrcpy. O curl (BR2_PACKAGE_LIBCURL_CURL, o lume-tv baixa o Chrome com ele)
# entra por BR2_PACKAGE_LUME_MODO_TV: toda chave BR2_PACKAGE_LIBCURL* na defconfig muda a etiqueta dos emuladores prontos
# (linux/cores/pecas.sh) e todos seriam compilados de novo.
for k in \
    BR2_PACKAGE_SPOTIFYD BR2_PACKAGE_UXPLAY BR2_PACKAGE_SCRCPY BR2_PACKAGE_LUME_ADB BR2_PACKAGE_LUME_MODO_TV \
    BR2_PACKAGE_DBUS BR2_PACKAGE_AVAHI BR2_PACKAGE_AVAHI_DAEMON BR2_PACKAGE_AVAHI_LIBDNSSD_COMPATIBILITY BR2_PACKAGE_LIBPLIST \
    BR2_PACKAGE_LIBUSB BR2_PACKAGE_FFMPEG BR2_PACKAGE_FFMPEG_SWSCALE \
    BR2_PACKAGE_GSTREAMER1 BR2_PACKAGE_GST1_PLUGINS_BASE \
    BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_ALSA BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_APP \
    BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_AUDIOCONVERT BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_AUDIORESAMPLE \
    BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_PLAYBACK BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_TYPEFIND \
    BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_VIDEOCONVERTSCALE BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_VOLUME \
    BR2_PACKAGE_GST1_PLUGINS_GOOD BR2_PACKAGE_GST1_PLUGINS_GOOD_PLUGIN_AUDIOPARSERS \
    BR2_PACKAGE_GST1_PLUGINS_GOOD_PLUGIN_AUTODETECT BR2_PACKAGE_GST1_PLUGINS_GOOD_PLUGIN_LEVEL \
    BR2_PACKAGE_GST1_PLUGINS_GOOD_PLUGIN_VIDEOFILTER \
    BR2_PACKAGE_GST1_PLUGINS_BAD BR2_PACKAGE_GST1_PLUGINS_BAD_PLUGIN_KMS BR2_PACKAGE_GST1_PLUGINS_BAD_PLUGIN_VIDEOPARSERS \
    BR2_PACKAGE_GST1_LIBAV
do
    setcfg "$k" y
done
# do ffmpeg só as bibliotecas (o scrcpy e o gst1-libav usam); o programa de linha de comando não vai na imagem
unsetcfg BR2_PACKAGE_FFMPEG_FFMPEG
# Navegador (Netflix etc.): o Google Chrome NÃO vai na imagem (não pode ser redistribuído), a pessoa baixa no aparelho.
# A imagem leva o cage (compositor Wayland de quiosque), o wlroots e as bibliotecas que o .deb oficial pede: nss/nspr,
# at-spi2, cups, libdrm, gbm, xkbcommon, as bibliotecas X (sem servidor X), pango/cairo/glib, expat, dbus, alsa,
# fontconfig e fontes. O bsdtar (libarchive) abre o .deb (formato ar) e o xz abre o data.tar.xz de dentro dele.
for k in \
    BR2_PACKAGE_CAGE BR2_PACKAGE_WLROOTS BR2_PACKAGE_LIBNSS BR2_PACKAGE_LIBNSPR BR2_PACKAGE_AT_SPI2_CORE BR2_PACKAGE_CUPS \
    BR2_PACKAGE_LIBXKBCOMMON BR2_PACKAGE_PANGO BR2_PACKAGE_CAIRO BR2_PACKAGE_LIBGLIB2 BR2_PACKAGE_EXPAT \
    BR2_PACKAGE_FONTCONFIG BR2_PACKAGE_DEJAVU BR2_PACKAGE_LIBERATION \
    BR2_PACKAGE_XORG7 BR2_PACKAGE_LIBXCB BR2_PACKAGE_XLIB_LIBX11 BR2_PACKAGE_XLIB_LIBXCOMPOSITE BR2_PACKAGE_XLIB_LIBXDAMAGE \
    BR2_PACKAGE_XLIB_LIBXEXT BR2_PACKAGE_XLIB_LIBXFIXES BR2_PACKAGE_XLIB_LIBXRANDR \
    BR2_PACKAGE_LIBARCHIVE BR2_PACKAGE_LIBARCHIVE_BSDTAR BR2_PACKAGE_XZ
do
    setcfg "$k" y
done
