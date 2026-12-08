#!/bin/sh
# linux/cores/pecas.sh com três emuladores inventados: mudou um, só ele é refeito. Uso: teste-pecas.sh PASTA
set -eu
REPO=$(cd "$(dirname "$0")/../../.." && pwd); T=$1
rm -rf "$T"; mkdir -p "$T"; LUME_PACOTES="$T/pkg"; export LUME_PACOTES
for c in aa bb cc-dd; do mkdir -p "$T/pkg/lume-core-$c"; echo "VERSION = 1" > "$T/pkg/lume-core-$c/lume-core-$c.mk"; done

# uma montagem de mentira: "compila" só o que ficou na defconfig e diz o que fez
monta() {
    tag=${1:-2025.02}; extra=${2:-}
    rm -rf "$T/out" "$T/sobre"; mkdir -p "$T/out/build" "$T/out/target/app0/sce_module"; : > "$T/out/build/packages-file-list.txt"
    { echo 'BR2_x86_x86_64_v2=y'; echo 'BR2_PACKAGE_HTOP=y'; [ -z "$extra" ] || echo "$extra"
      for c in AA BB CC_DD; do echo "BR2_PACKAGE_LUME_CORE_$c=y"; done; } > "$T/cfg"
    sh "$REPO/linux/cores/pecas.sh" usar "$T/cfg" "$tag" "$T/pecas" "$T/sobre" > "$T/usar.txt"
    feitos=""
    for c in aa bb cc-dd; do
        grep -q "LUME_CORE_$(echo $c | tr 'a-z-' 'A-Z_')=y" "$T/cfg" || continue
        feitos="$feitos$c "
        f="app0/sce_module/lume_$(echo $c | tr - _).prx"; cat "$T/pkg/lume-core-$c/"* > "$T/out/target/$f"
        echo "lume-core-$c,./$f" >> "$T/out/build/packages-file-list.txt"
    done
    sh "$REPO/linux/cores/pecas.sh" guardar "$T/cfg" "$tag" "$T/pecas" "$T/out" > "$T/guardar.txt"
    cp -a "$T/sobre/." "$T/out/target/"
    # o sistema sai sempre com os três, cada um igual à receita de agora
    for c in aa bb cc-dd; do cat "$T/pkg/lume-core-$c/"* | cmp -s - "$T/out/target/app0/sce_module/lume_$(echo $c | tr - _).prx" || echo "ERRADO:$c"; done
    echo "[${feitos% }]"
}
monta                                                        # primeira: todos
monta                                                        # nada mudou: nenhum
echo "VERSION = 2" > "$T/pkg/lume-core-bb/lume-core-bb.mk"; monta    # versão de um
echo "remendo" > "$T/pkg/lume-core-cc-dd/0001-x.patch"; monta        # remendo em outro
monta 2025.02 'BR2_PACKAGE_EVTEST=y'                         # programa que não interessa aos emuladores: nenhum
monta 2025.02 'BR2_OPTIMIZE_3=y'                             # compilador: todos
monta 2026.02                                                # Buildroot novo: todos
for t in "$T"/pecas/lume-core-aa-*.tar; do echo x >> "$t"; done; monta 2026.02   # arquivo estragado: refaz
echo "guardados: $(ls "$T"/pecas/*.tar | wc -l | tr -d ' ')"          # só os atuais
