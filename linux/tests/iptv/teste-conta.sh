#!/bin/sh
# Listas da TV ao vivo na conta Lume: leitura, cópia, junção e o cliente de conta de verdade contra um servidor falso.
set -e
R=$(cd "$(dirname "$0")/../../.." && pwd); P="$R/ps4"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
g++ -O1 -g -std=gnu++17 -w -fsanitize=address,undefined -fno-sanitize-recover=undefined -DLUME_LINUX -DDATA_DIR='"."' -DCLOUD_CFG='"./nuvem.txt"' \
    -I "$P/tests/falso" -I "$P/SDL2" -I "$P/vendor/bearssl/inc" -I "$R/linux/app/compat" -o "$T/conta" \
    "$R/linux/tests/iptv/teste-conta.cpp" "$R/linux/app/compat/lume_iptv_conta.cpp" "$P/SDL2/lume_cloud.cpp" "$P/SDL2/lume_https.cpp" \
    -x c "$P/SDL2/qrcodegen.c" -x none "$P/vendor/bearssl/lib/libbearssl-ps4.a" -lpthread
cd "$T"; r=0; ASAN_OPTIONS=detect_leaks=0 ./conta > saida.txt 2>&1 || r=$?; cat saida.txt
# o registro nunca mostra endereço de lista
if grep -F "[iptv]" saida.txt | grep -qE "https?://|example\.(com|net|org)"; then echo "FALHOU: endereço de lista no registro"; exit 1; fi
exit $r
