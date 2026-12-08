#!/bin/sh
# Emuladores prontos de uma montagem para a outra: só é refeito o que mudou.
# Cada emulador vira um arquivo PASTA/<pacote>-<etiqueta>.tar. A etiqueta é calculada da receita dele (versão, opções e
# remendos), da versão do Buildroot e das ferramentas e bibliotecas usadas para compilar: mudou algo disso, ela não bate
# mais e o emulador é compilado de novo.
#   usar    DEFCONFIG TAG PASTA SOBREPOR   tira da defconfig os que já estão prontos e abre os arquivos em SOBREPOR
#   guardar DEFCONFIG TAG PASTA SAIDA      guarda os que acabaram de ser compilados (SAIDA = pasta O= do Buildroot)
#                                          e apaga os que ninguém usa mais
# DEFCONFIG, nos dois, é a de linux/buildroot/prepare-defconfig.sh. "usar" grava a lista completa em DEFCONFIG.emuladores.
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
PKGS=${LUME_PACOTES:-$REPO/linux/buildroot/external/package}
FORMATO=1   # suba para refazer todos

erro() { echo "pecas: $*" >&2; exit 1; }
ACAO=${1:-}; CFG=${2:-}; TAG=${3:-}; PASTA=${4:-}; DEST=${5:-}
[ -n "$DEST" ] && [ -f "$CFG" ] || erro "uso: pecas.sh usar|guardar DEFCONFIG TAG PASTA SOBREPOR|SAIDA"
mkdir -p "$PASTA"

opcao() { echo "BR2_PACKAGE_$(echo "$1" | tr 'a-z-' 'A-Z_')"; }
# o que muda o código gerado em todos: processador, compilador, glibc e as bibliotecas que os emuladores usam
COMUM=$( { echo "$FORMATO $TAG"; grep -E '^BR2_(x86|TOOLCHAIN|GCC|BINUTILS|GLIBC|OPTIMIZE|ENABLE|SHARED|STATIC|SSP|RELRO|FORTIFY|PIC|TARGET_(OPT|LD)|GLOBAL_PATCH|KERNEL_HEADERS|PACKAGE_HOST_LINUX_HEADERS|PACKAGE_(MESA3D|OPENSSL|LIBOPENSSL|LIBCURL|ZLIB))' "$CFG" | LC_ALL=C sort; } | sha256sum | cut -d' ' -f1)
etiqueta() {
    { echo "$COMUM"; cd "$PKGS/$1" && find . -type f | LC_ALL=C sort | while read -r f; do sha256sum "$f"; done; } | sha256sum | cut -c1-20
}

case "$ACAO" in
usar)
    LISTA="$CFG.emuladores"; : > "$LISTA"; mkdir -p "$DEST"; prontos=0; refazer=""
    for d in "$PKGS"/lume-core-*; do
        p=$(basename "$d"); o=$(opcao "$p")
        grep -qxF "$o=y" "$CFG" || continue
        e=$(etiqueta "$p"); echo "$p $e" >> "$LISTA"
        t="$PASTA/$p-$e.tar"
        if [ -s "$t" ] && (cd "$PASTA" && sha256sum -c "$p-$e.tar.sha256") > /dev/null 2>&1; then
            tar -xf "$t" -C "$DEST"
            grep -vxF "$o=y" "$CFG" > "$CFG.tmp"; mv "$CFG.tmp" "$CFG"
            prontos=$((prontos + 1))
        else
            refazer="$refazer $p"
        fi
    done
    [ -s "$LISTA" ] || erro "nenhum emulador na defconfig"
    echo "emuladores prontos: $prontos; para compilar:${refazer:- nenhum}"
    ;;
guardar)
    LISTA="$CFG.emuladores"; [ -s "$LISTA" ] || erro "rode \"usar\" antes"
    while read -r p e; do
        grep -qxF "$(opcao "$p")=y" "$CFG" || continue   # já estava pronto
        sed -n "s|^$p,\./||p" "$DEST/build/packages-file-list.txt" > "$PASTA/lista"
        grep -q '^app0/sce_module/lume_.*\.prx$' "$PASTA/lista" || erro "$p não instalou nenhum emulador"
        tar -cf "$PASTA/$p-$e.tar" --owner=0 --group=0 -C "$DEST/target" -T "$PASTA/lista"
        (cd "$PASTA" && sha256sum "$p-$e.tar" > "$p-$e.tar.sha256")
        echo "guardado: $p"
    done < "$LISTA"
    rm -f "$PASTA/lista"
    for t in "$PASTA"/*.tar; do
        [ -e "$t" ] || continue
        n=$(basename "$t" .tar)
        grep -qxF "${n%-*} ${n##*-}" "$LISTA" || { rm -f "$t" "$t.sha256"; echo "apagado (versão antiga): $n"; }
    done
    ;;
*) erro "ação desconhecida: $ACAO" ;;
esac
