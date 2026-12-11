#!/bin/sh
# Telas do Lume (PS4, Bartop 16:9 e Bartop 4:3) com dados inventados.
#   telas.sh               confere cada tela nos pontos desenhados e a navegação, com os detectores de erro de memória ligados
#   telas.sh tempo         mede o tempo dos quadros (limite: LUME_LIMITE_MS, padrão 4)
#   telas.sh fotos PASTA   grava as fotos em PNG
set -e
P=$(cd "$(dirname "$0")/../.." && pwd); D="$P/tests/telas"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; M="${1:-confere}"; R=0
python3 "$D/imagens.py" abre "$P/assets" "$T/img"
for V in ${LUME_SO:-ps4:1920: bartop-16x9:1920:-DLUME_LINUX bartop-4x3:1440:-DLUME_LINUX}; do
    N=${V%%:*}; W=${V#*:}; F=${W#*:}; W=${W%%:*}; O="-O2"; [ "$M" = confere ] && O="-O1 -g -fsanitize=address,undefined -fno-sanitize-recover=undefined"
    g++ $O -std=gnu++17 -fno-exceptions -w -DLUME_TESTE $F -o "$T/$N" "$D/telas.cpp"
    echo "== $N"
    if [ "$M" = fotos ]; then mkdir -p "$2/$N"; "$T/$N" "$W" "$T/img" fotos "$2/$N" || echo "aviso: $N teve falhas no modo fotos (quem confere é o telas.sh sem fotos)"; python3 "$D/imagens.py" grava "$2/$N"
    else ASAN_OPTIONS=detect_leaks=0 "$T/$N" "$W" "$T/img" "$M" || R=1; fi
done
exit $R
