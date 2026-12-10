#!/bin/sh
# Compila o console de mentira. Uso: compila_console.sh SAIDA [-DLUME_LINUX]   (BearSSL: a biblioteca do próprio repositório)
set -e
P=$(cd "$(dirname "$0")/.." && pwd); S=$1; shift
TV=""; case " $* " in *" -DLUME_LINUX "*) TV="$P/../linux/tests/iptv/iptv-falso.cpp";; esac   # Bartop: a TV ao vivo de mentira (sem rede e sem ffmpeg)
g++ -O1 -g -std=gnu++17 -w "$@" -DDATA_DIR='"."' -DCLOUD_CFG='"./nuvem.txt"' -I "$P/tests/falso" -I "$P/SDL2" -I "$P/vendor/bearssl/inc" -o "$S" \
    "$P/tests/console_conta.cpp" "$P/SDL2/lume_core.cpp" "$P/SDL2/lume_https.cpp" "$P/SDL2/lume_cloud.cpp" "$P/SDL2/lume_capas.cpp" $TV -x c "$P/SDL2/qrcodegen.c" -x none "$P/vendor/bearssl/lib/libbearssl-ps4.a" -lpthread
