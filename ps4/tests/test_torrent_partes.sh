#!/bin/sh
# Torrent maior que 96 MB baixa até o fim, também depois de fechar e abrir. Roda no Linux (ubuntu do GitHub).
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; mkdir "$T/d"
g++ -O1 -std=gnu++17 -I "$P/torrent/include" -o "$T/t" "$P/tests/test_torrent_partes.cpp" \
    "$P/torrent/src/piece_manager.cpp" "$P/torrent/src/metainfo.cpp" "$P/torrent/src/bencode.cpp"
"$T/t" "$T/d" > "$T/saida"; cat "$T/saida"
printf 'abertas=96\nbaixadas=130\nretomadas=100 fim=130\n' | cmp -s - "$T/saida" || { echo "FALHOU: o torrent parou antes do fim"; exit 1; }
echo "ok: torrent maior que 96 MB baixa inteiro"
