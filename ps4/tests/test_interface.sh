#!/bin/sh
# Interface do Lume com dados inventados (roda no Linux; LUME_SO limita os aparelhos, como em telas/telas.sh):
# letras que faltam na fonte, tarefas divididas entre threads, cada tela conferida nos pontos desenhados, navegação e tempo dos quadros.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
python3 "$P/tests/telas/letras.py"
for S in address,undefined thread; do
    g++ -O1 -g -std=gnu++17 -fsanitize=$S -fno-sanitize-recover=all -I "$P/SDL2" -o "$T/f" "$P/tests/test_fluidez.cpp" -lpthread; "$T/f"
done
sh "$P/tests/telas/telas.sh" confere
LUME_LIMITE_MS=${LUME_LIMITE_MS:-8} sh "$P/tests/telas/telas.sh" tempo      # máquina do GitHub: mais lenta e dividida; a meta é 4
