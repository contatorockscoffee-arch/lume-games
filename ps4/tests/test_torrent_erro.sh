#!/bin/sh
# Erro numa linha paralela do torrent não fecha o Lume (ver test_torrent_erro.cpp). Roda no Linux, sem rede.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
S=""; for f in "$P"/torrent/src/*.cpp; do case "$f" in *shim.cpp|*lume_torrent_bridge.cpp) ;; *) S="$S $f";; esac; done
g++ -O1 -std=gnu++17 -pthread -I "$P/torrent/include" -o "$T/t" "$P/tests/test_torrent_erro.cpp" $S
if "$T/t" "$T"; then echo "ok: erro no torrent não fecha o app"; else echo "FALHOU: o erro no torrent fechou o programa"; exit 1; fi
