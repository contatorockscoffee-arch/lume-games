#!/bin/sh
# Sem linha livre no PS4, o torrent não fecha o Lume (ver test_torrent_linhas.cpp). Roda no Linux, sem rede.
# $1 (opcional): outra pasta torrent/src para comparar (ex.: a versão antiga).
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
SRC=${1:-$P/torrent/src}
S=""; for f in "$SRC"/*.cpp; do case "$f" in *shim.cpp|*lume_torrent_bridge.cpp) ;; *) S="$S $f";; esac; done
g++ -O1 -std=gnu++17 -pthread -I "$P/torrent/include" -o "$T/t" "$P/tests/test_torrent_linhas.cpp" $S -ldl
if "$T/t" "$T"; then echo "ok: sem linha livre o torrent não fecha o app"; else echo "FALHOU: sem linha livre o torrent fechou o programa"; exit 1; fi
