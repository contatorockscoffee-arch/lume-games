#!/bin/bash
# Troca os arquivos da release "capas" sem deixar a release sem eles no meio do caminho.
#   trocar-capas.sh consertar            uma troca parou no meio: devolve o arquivo anterior ao lugar
#   trocar-capas.sh trocar <arquivo>...  sobe como NOME.novo, confere o tamanho de todos e só então troca os nomes
# O que estava publicado fica ao lado como NOME.anterior. Teste: desktop/test/test-capas-pacote.js (com um gh de mentira).
set -euo pipefail
R="repos/${GITHUB_REPOSITORY:?}/releases"
lista() { gh api "$R/tags/capas" --jq '.assets[] | [.id, .name, .size, .state] | @tsv' | tr -d '\r'; }
campo() { lista | awk -F'\t' -v n="$1" -v c="$2" '$2 == n { print $c }'; }
nome() { gh api -X PATCH "$R/assets/$1" -f "name=$2" >/dev/null; }
apagar() { local id; id=$(campo "$1" 1); [ -z "$id" ] || gh api -X DELETE "$R/assets/$id" >/dev/null; }
case "${1:-}" in
  consertar)
    for n in capas-desktop.tar capas.pak capas-grandes.pak banco-capas.tar; do
      if [ -z "$(campo "$n" 1)" ] && [ -n "$(campo "$n.anterior" 1)" ]; then nome "$(campo "$n.anterior" 1)" "$n"; echo "$n voltou ao lugar."; fi
    done ;;
  trocar)
    shift; T=$(mktemp -d)
    for f in "$@"; do
      n=$(basename "$f"); test -s "$f" || { echo "$n está vazio"; exit 1; }
      apagar "$n.novo"; cp "$f" "$T/$n.novo"; gh release upload capas "$T/$n.novo"; rm "${T:?}/${n:?}.novo"
    done
    for f in "$@"; do
      n=$(basename "$f")
      [ "$(campo "$n.novo" 3) $(campo "$n.novo" 4)" = "$(wc -c < "$f" | tr -d ' ') uploaded" ] || { echo "$n não subiu inteiro. Nada foi trocado."; exit 1; }
    done
    for f in "$@"; do
      n=$(basename "$f")
      if [ -n "$(campo "$n" 1)" ]; then apagar "$n.anterior"; nome "$(campo "$n" 1)" "$n.anterior"; fi
      nome "$(campo "$n.novo" 1)" "$n"; echo "$n trocado."
    done ;;
  *) echo "uso: trocar-capas.sh consertar | trocar arquivo..."; exit 1 ;;
esac
