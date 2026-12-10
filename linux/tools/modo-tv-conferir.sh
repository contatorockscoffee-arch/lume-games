#!/bin/bash
# Confere o Modo TV (receptores, espelhamento e navegador) numa montagem do Buildroot.
# Uso: modo-tv-conferir.sh PASTA_O_DO_BUILDROOT PASTA_DO_REPOSITORIO
# Chamado pelo passo "Conferir o resultado" de .github/workflows/linux.yml (e pelo teste rápido dos pacotes).
#   1. arquivos obrigatórios no sistema (programas, servidor do scrcpy, regra do D-Bus, plugins do GStreamer)
#   2. nada de AVX no spotifyd, uxplay, scrcpy e adb (o Pentium G2030 não tem)
#   3. o Google Chrome oficial (.deb amd64) é baixado SÓ aqui, no computador da montagem, para conferir que toda
#      biblioteca que ele pede existe no sistema. O .deb nunca entra na imagem nem no Artifacts.
set -u
out=${1:?pasta O do Buildroot}
repo=${2:?pasta do repositorio}
t="$out/target"
fal=0
erro=0

# ---- 0. o Kconfig descarta em silêncio a chave com dependência faltando: confere o .config final ----------------
cfg="$out/.config"
for k in BR2_PACKAGE_SPOTIFYD BR2_PACKAGE_UXPLAY BR2_PACKAGE_SCRCPY BR2_PACKAGE_LUME_ADB BR2_PACKAGE_LIBCURL_CURL \
         BR2_PACKAGE_CAGE BR2_PACKAGE_WLROOTS BR2_PACKAGE_LIBNSS BR2_PACKAGE_LIBNSPR BR2_PACKAGE_AT_SPI2_CORE BR2_PACKAGE_CUPS \
         BR2_PACKAGE_LIBXKBCOMMON BR2_PACKAGE_PANGO BR2_PACKAGE_CAIRO BR2_PACKAGE_FONTCONFIG BR2_PACKAGE_DEJAVU BR2_PACKAGE_LIBERATION \
         BR2_PACKAGE_XORG7 BR2_PACKAGE_LIBXCB BR2_PACKAGE_XLIB_LIBX11 BR2_PACKAGE_XLIB_LIBXCOMPOSITE BR2_PACKAGE_XLIB_LIBXDAMAGE \
         BR2_PACKAGE_XLIB_LIBXEXT BR2_PACKAGE_XLIB_LIBXFIXES BR2_PACKAGE_XLIB_LIBXRANDR BR2_PACKAGE_LIBARCHIVE_BSDTAR BR2_PACKAGE_XZ \
         BR2_PACKAGE_AVAHI_DAEMON BR2_PACKAGE_AVAHI_LIBDNSSD_COMPATIBILITY BR2_PACKAGE_LIBPLIST BR2_PACKAGE_GST1_LIBAV \
         BR2_PACKAGE_GST1_PLUGINS_BAD_PLUGIN_KMS BR2_PACKAGE_GST1_PLUGINS_BAD_PLUGIN_VIDEOPARSERS BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_ALSA \
         BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_APP BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_VIDEOCONVERTSCALE BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_AUDIOCONVERT \
         BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_AUDIORESAMPLE BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_PLAYBACK BR2_PACKAGE_GST1_PLUGINS_BASE_PLUGIN_TYPEFIND; do
    grep -qx "$k=y" "$cfg" || { echo "o Buildroot descartou $k (dependência faltando?)"; fal=1; }
done
[ "$fal" -eq 0 ] || { echo "Modo TV: chaves descartadas pelo Kconfig"; exit 1; }
echo "ok: todas as chaves do Modo TV estão no .config"

# ---- 1. arquivos obrigatórios -------------------------------------------------------------------------------
for f in usr/bin/spotifyd usr/bin/uxplay usr/bin/scrcpy usr/share/scrcpy/scrcpy-server usr/bin/adb usr/bin/cage \
         usr/bin/bsdtar usr/bin/curl etc/dbus-1/system.d/spotifyd.conf \
         usr/lib/libdns_sd.so.1 usr/lib/libplist-2.0.so.4; do
    # (o número da versão das bibliotecas pode mudar: aceita qualquer versão do mesmo nome)
    case "$f" in
        *.so.*) base=${f%%.so.*}; ls "$t/$base".so.* > /dev/null 2>&1 || { echo "faltou no sistema: /$base.so.*"; fal=1; } ;;
        *) test -e "$t/$f" || { echo "faltou no sistema: /$f"; fal=1; } ;;
    esac
done
# plugins do GStreamer que o uxplay usa: tela (kmssink), H.264, AAC/ALAC (libav), som (alsa) e os elementos de ligação
for p in kms videoparsersbad libav alsa app audioconvert audioresample playback typefindfunctions videoconvertscale volume \
         level audioparsers autodetect videofilter; do
    test -e "$t/usr/lib/gstreamer-1.0/libgst$p.so" || { echo "faltou o plugin do GStreamer: libgst$p.so"; fal=1; }
done
# o que o uxplay pede em tempo de execução (se faltar o decodificador, o uxplay sai logo). O gst1-libav cria os nomes
# avdec_* na hora, a partir dos codecs do ffmpeg ("avdec_" + nome), então eles não aparecem escritos no .so:
# confere o plugin, a libavcodec e os decodificadores ligados na configuração do ffmpeg compilado.
test -e "$t/usr/lib/gstreamer-1.0/libgstlibav.so" || { echo "faltou o plugin do GStreamer: libgstlibav.so"; fal=1; }
ls "$t"/usr/lib/libavcodec.so.* > /dev/null 2>&1 || { echo "faltou a libavcodec"; fal=1; }
ffcfg=$(ls "$out"/build/ffmpeg-*/config_components.h "$out"/build/ffmpeg-*/config.h 2> /dev/null)
for e in H264 AAC ALAC; do
    [ -n "$ffcfg" ] && grep -qx "#define CONFIG_${e}_DECODER 1" $ffcfg || { echo "ffmpeg sem o decodificador ${e} (avdec_$(echo $e | tr A-Z a-z))"; fal=1; }
done
# a regra do D-Bus tem que permitir ao root os dois nomes e o envio de mensagens a eles
conf="$t/etc/dbus-1/system.d/spotifyd.conf"
for s in 'own_prefix="org.mpris.MediaPlayer2.spotifyd"' 'own_prefix="rs.spotifyd"' 'send_destination_prefix="org.mpris.MediaPlayer2.spotifyd"' 'send_destination_prefix="rs.spotifyd"' 'user="root"'; do
    grep -qF "$s" "$conf" 2> /dev/null || { echo "spotifyd.conf sem $s"; fal=1; }
done
# o scrcpy procura o servidor em /usr/share/scrcpy/scrcpy-server (prefixo /usr): o caminho está dentro do programa
strings "$t/usr/bin/scrcpy" 2> /dev/null | grep -q '/usr' || echo "::warning::scrcpy sem o prefixo /usr (conferir onde ele procura o servidor)"
# não para aqui: as partes 2 e 3 também rodam, para uma montagem mostrar todos os problemas de uma vez
if [ "$fal" -eq 0 ]; then
    echo "ok: Modo TV (spotifyd, uxplay, scrcpy, adb, cage, bsdtar, curl, plugins do GStreamer) está no sistema"
else echo "Modo TV: faltam arquivos no sistema"; erro=1; fi

fal=0
# o adb usa o boringssl embutido (estático): se pedir libcrypto.so/libssl.so sem número, carrega a do OpenSSL e não abre
if readelf -d "$t/usr/bin/adb" 2> /dev/null | grep -qE 'NEEDED.*\[lib(crypto|ssl)\.so\]'; then
    echo "o adb pede libcrypto.so/libssl.so sem versão (boringssl compartilhado): no aparelho ele carrega o OpenSSL e não abre"; erro=1
fi
# ---- 2. nada de AVX -----------------------------------------------------------------------------------------
sa="$repo/linux/tools/sem-avx.sh"
bin_sem_strip() {   # $1 = padrão da pasta de compilação (a cópia SEM strip tem o nome das funções)
    ls $1 2> /dev/null | head -n 1
}
# uxplay e scrcpy: C puro, nenhum AVX é aceito
# (o uxplay compila dentro da própria pasta, o scrcpy em build/app: procura o executável em qualquer lugar da pasta)
achar_bin() { find "$out"/build/$1-[0-9]* -name "$1" -type f -perm -u+x 2> /dev/null | head -n 1; }
for f in "$(achar_bin uxplay)" "$(achar_bin scrcpy)"; do
    test -s "$f" || { echo "não achei o programa sem strip (uxplay ou scrcpy)"; fal=1; continue; }
    sh "$sa" "$f" || { echo "instruções AVX em $f"; fal=1; }
done
# spotifyd (Rust) e adb (C++ com BoringSSL): o código próprio sai sem AVX (x86-64-v2), mas as rotinas de criptografia
# (ring, aws-lc, BoringSSL) e as bibliotecas Rust com versões "avx2" trazem montagem com AVX que só roda se a CPU
# declarar (cpuid). Essas ficam liberadas e são listadas; qualquer outra função com AVX derruba a montagem.
# fma_with_fma: o compiler_builtins do Rust pergunta à CPU (cpuid) se há FMA; o G2030 não tem e usa a versão comum.
# beeu_mod_inverse_vartime (BoringSSL do adb, p256): a BoringSSL só chama quando a CPU declara AVX.
LIB_CPUID='(fma_with_fma|beeu_|avx|AVX|ring|aws_lc|aes|gcm|ghash|sha[0-9]|chacha|poly1305|bn_|OPENSSL|CRYPTO|memchr|crc32|blake|curve25519|x25519|p256|nistz|rsaz|fiat|simd|base64|hex)'
for f in "$(bin_sem_strip "$out/build/spotifyd-*/target/x86_64-unknown-linux-gnu/release/spotifyd")" \
         "$(find "$out"/build/lume-adb-*/buildroot-build -name adb -type f -perm -u+x 2> /dev/null | head -n 1)"; do
    test -s "$f" || { echo "não achei o programa sem strip: $f"; fal=1; continue; }
    ruins=$(sh "$sa" "$f" | sed -n 's/^AVX em //p')
    echo "$(basename "$f"): $(printf '%s\n' "$ruins" | grep -c .) funções com AVX"
    outras=$(printf '%s\n' "$ruins" | grep -vE "$LIB_CPUID" || true)
    if [ -n "$outras" ]; then echo "AVX fora das rotinas que escolhem pela CPU em $f:"; printf '%s\n' "$outras" | head -n 30; fal=1; fi
    printf '%s\n' "$ruins" | grep -E "$LIB_CPUID" | head -n 5 | sed 's/^/  liberada (escolhida pela CPU): /'
done
[ "$fal" -eq 0 ] || { echo "Modo TV: AVX ou programa sem strip faltando"; erro=1; }
[ "$fal" -eq 0 ] && echo "ok: spotifyd, uxplay, scrcpy e adb sem AVX (fora das rotinas escolhidas pela CPU)"

# ---- 3. as bibliotecas do Google Chrome ---------------------------------------------------------------------
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
curl -fsSL --retry 3 -o "$d/chrome.deb" https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb || { echo "não consegui baixar o .deb do Chrome"; exit 1; }
# um .deb é um arquivo "ar": data.tar.xz tem os arquivos. Só o programa principal é extraído.
ar p "$d/chrome.deb" data.tar.xz | tar -xJ -C "$d" ./opt/google/chrome/chrome || { echo "não consegui abrir o .deb do Chrome"; exit 1; }
chrome="$d/opt/google/chrome/chrome"
test -s "$chrome" || { echo "o .deb do Chrome não trouxe opt/google/chrome/chrome"; exit 1; }
rm -f "$d/chrome.deb"

achar() { for p in "$t/lib/$1" "$t/usr/lib/$1"; do [ -e "$p" ] && { echo "$p"; return 0; }; done; return 1; }
needed() { readelf -d "$1" 2> /dev/null | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p'; }
faltam=""
visto=" "
fila=$(needed "$chrome")
for l in $fila; do
    p=$(achar "$l") || { faltam="$faltam $l"; continue; }
    visto="$visto$l "
done
# uma volta a mais: o que as bibliotecas encontradas pedem (uma biblioteca do sistema sem a sua dependência não abre)
for l in $fila; do
    p=$(achar "$l") || continue
    for m in $(needed "$(readlink -f "$p")"); do
        case "$visto" in *" $m "*) continue ;; esac
        achar "$m" > /dev/null || faltam="$faltam $m(pedida por $l)"
        visto="$visto$m "
    done
done
n=$(printf '%s\n' $fila | grep -c .)
if [ -n "$faltam" ]; then
    echo "O Chrome oficial pede bibliotecas que o sistema não tem:"
    printf '  %s\n' $faltam
    exit 1
fi
echo "ok: as $n bibliotecas que o Chrome oficial pede estão no sistema"
[ "$erro" -eq 0 ] || exit 1
