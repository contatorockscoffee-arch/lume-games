#!/bin/sh
# Capas em aberturas seguidas do app, com um contador do que é pedido à internet: a do pacote não é pedida, a escolhida pela pessoa vence
# a do pacote, e na segunda abertura, ou quando a lista muda o endereço da capa do mesmo jogo, nada é pedido de novo.
# O primeiro argumento troca a pasta do código, para conferir que a versão antiga falha.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); C=${1:-$P/SDL2}; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
{
    sed -n '/^struct Job {/,/^\/\/ Itens que saíram do catálogo/p' "$C/main.cpp"
    sed -n '/^\/\/ ---- 2.4.1: pacote de capas embutido/,/^static bool capasRead(/p' "$C/main.cpp" | sed '$d'
    sed -n '/^static void queueAllMissingCoverJobs() {/,/^}/p; /^static bool looksLikeImage(/,/^}/p; /^static uint8_t\* capaBaixar(/,/^}/p' "$C/main.cpp"
    echo 'static void scanNewCover(const char*, const char*, void*) {}'
    sed -n '/^static int workerMain(/,/^}/p' "$C/main.cpp"
    grep -q '^static bool listaBuscar' "$C/main.cpp" && echo 'static bool listaBuscar(bool) { return true; } static bool listaUsaFeeds() { return false; }'
    :
} > "$T/recorte.h"
g++ -O1 -std=gnu++17 -w -I "$T" -I "$P/tests/falso" -I "$C" -o "$T/t" "$P/tests/test_capas_abertura.cpp" "$C/lume_core.cpp" "$C/lume_capas.cpp"
cd "$T"
jogo() { printf '"https://example.com/%s.pkg":{"name":"Jogo Teste %s","title_id":"CUSA9000%s","cover_url":"%s"%s}' "$1" "$1" "$1" "$2" "$3"; }
lista() { printf '{"DATA":{%s,%s,%s,%s,%s}}' "$(jogo 1 https://example.com/pacote.png)" "$(jogo 2 "https://example.com/$1")" "$(jogo 3 https://example.com/404.png)" "$(jogo 4 https://example.com/503.png)" "$(jogo 5 https://example.com/conta/capa/escolhida.png ',"cover_own":"1"')"; }
lista boa.png > l1.json; lista outro-endereco.png > l2.json
./t pacote
F=0; confere() { [ "$2" = "$3" ] && echo "ok: $1" || { echo "FALHOU: $1 (pediu: $2; era: $3)"; F=1; }; }
abre() { ./t "$1" 2>&1 >/dev/null | tr ' ' '\n' | sort | tr '\n' ' ' | sed 's/ $//'; }
confere "primeira abertura: só o que falta, e a escolhida mesmo com o jogo no pacote" "$(abre l1.json)" "404.png 503.png boa.png escolhida.png"
confere "segunda abertura: nenhum pedido" "$(abre l1.json)" "nada"
confere "lista nova com outro endereço para o mesmo jogo: nenhum pedido" "$(abre l2.json)" "nada"
exit $F
