#!/bin/sh
# PS4 2.6.7: no PS4, condition_variable::wait_for/wait_until fecha o app quando o tempo esgota (o libc++ não conhece o
# código de "tempo esgotado" do PS4 e chama std::terminate dentro de __do_timed_wait; CE-34878-0 ao abrir com um
# torrent na fila). Nenhum try/catch segura isso, então o torrent não pode usar espera com tempo marcado: usa lume_espera.
# $1 (opcional): outra pasta torrent/src para comparar (ex.: a versão antiga).
P=$(cd "$(dirname "$0")/.." && pwd); SRC=${1:-$P/torrent/src}
achou=$(grep -nE '\.(wait_for|wait_until)[[:space:]]*\(' "$SRC"/*.cpp "$P"/torrent/include/*.hpp 2>/dev/null)
if [ -n "$achou" ]; then echo "$achou"; echo "FALHOU: o torrent usa espera com tempo marcado (fecha o Lume no PS4)"; exit 1; fi
echo "ok: o torrent não usa espera com tempo marcado"
