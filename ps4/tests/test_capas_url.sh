#!/bin/sh
# O PS4 e o Bartop calculam a mesma chave que o Lume do PC grava no pacote para a capa do catálogo. Endereços inventados.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/t.cpp" <<'FIM'
#include <stdio.h>
#include "lume_capas.h"
int main(int n, char** a) { for (int i = 1; i < n; i++) printf("%016llx\n", (unsigned long long)lume_capas_hash_url(a[i])); }
FIM
g++ -O1 -std=gnu++17 -w -I "$P/SDL2" -o "$T/t" "$T/t.cpp" "$P/SDL2/lume_capas.cpp"
set -- "https://exemplo.test/a.png" "https://exemplo.test/Jogo%20Teste%20(USA).png?x=1&y=2" "https://exemplo.test/ação.jpg" \
       "https://um.test/catalog/capa/ab.png" "https://outro.test/catalog/capa/ab.png" "" "data:image/png;base64,AA"
"$T/t" "$@" > "$T/c"
node -e 'const K=require(process.argv[1]);for(const u of process.argv.slice(2)){const k=K.url(u);console.log(k?K.hashHex(k):"0".repeat(16))}' "$P/../desktop/app/capas-chave.js" "$@" > "$T/js"
cmp "$T/c" "$T/js" || { echo "FALHOU: a chave da capa é diferente no PC e no PS4"; exit 1; }
[ "$(sed -n 4p "$T/c")" = "$(sed -n 5p "$T/c")" ] || { echo "FALHOU: capa enviada ao servidor depende do endereço"; exit 1; }
# nada de baixar sem olhar o pacote e a anotação de capa que não existe
grep -q 'fileExists(path) || capasHasUrl(url)' "$P/SDL2/main.cpp" && grep -q '!\*key || capaNaoExiste(url)) return;' "$P/SDL2/main.cpp" || { echo "FALHOU: capa do pacote ou inexistente volta a ser baixada"; exit 1; }
echo "ok: capa do catálogo tem a mesma chave no PC, no PS4 e no Bartop"
