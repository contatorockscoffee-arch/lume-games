#!/bin/sh
# Gera um pacote do Buildroot (BR2_EXTERNAL LUME) para cada linha de linux/cores/cores.tsv e a lista em Config.in.
# Rode de novo sempre que mudar a tabela; o teste (linux/tests/test-linux-config.sh) confere que está em dia.
# Uso: sh linux/cores/gerar-pacotes.sh [pasta-external]   (padrão: linux/buildroot/external)
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
EXT=${1:-$REPO/linux/buildroot/external}
TSV="$REPO/linux/cores/cores.tsv"
MARCA='# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.'
TAB=$(printf '\t')

# apaga os pacotes gerados antes (os escritos à mão, sem a marca, ficam)
for d in "$EXT"/package/lume-core-*; do
    [ -d "$d" ] || continue
    if grep -qF "$MARCA" "$d"/*.mk 2>/dev/null; then rm -rf "$d"; fi
done

{
    echo 'source "$BR2_EXTERNAL_LUME_PATH/package/lume/Config.in"'
    echo 'source "$BR2_EXTERNAL_LUME_PATH/package/lume-core-pcsx-rearmed/Config.in"'
    echo 'source "$BR2_EXTERNAL_LUME_PATH/package/lume-core-snes9x2010/Config.in"'
    echo 'source "$BR2_EXTERNAL_LUME_PATH/package/lume-core-mupen64plus-next/Config.in"'
    echo 'source "$BR2_EXTERNAL_LUME_PATH/package/lume-core-play/Config.in"'
} > "$EXT/Config.in"

grep -v '^#' "$TSV" | grep -v '^$' | while IFS="$TAB" read -r arq repo commit sub pasta mk vars so lic; do
    pkg="lume-core-$(echo "$arq" | tr '_' '-')"
    VAR=$(echo "$pkg" | tr 'a-z-' 'A-Z_')
    dir="$EXT/package/$pkg"
    mkdir -p "$dir"
    # remendos do core (linux/cores/remendos/<core>/*.patch): o Buildroot aplica os que estão na pasta do pacote
    if [ -d "$REPO/linux/cores/remendos/$arq" ]; then cp "$REPO/linux/cores/remendos/$arq"/*.patch "$dir/"; fi
    [ "$vars" = "-" ] && vars=""
    cat > "$dir/Config.in" <<CFG
$MARCA
config BR2_PACKAGE_$VAR
	bool "$pkg"
	depends on BR2_PACKAGE_LUME
	help
	  Core libretro $repo, instalado como /app0/sce_module/lume_$arq.prx.
CFG
    {
        echo "$MARCA"
        echo "# $arq: $repo ($lic)"
        echo
        echo "${VAR}_VERSION = $commit"
        if [ "$sub" = s ]; then
            echo "${VAR}_SITE = https://github.com/$repo.git"
            echo "${VAR}_SITE_METHOD = git"
            echo "${VAR}_GIT_SUBMODULES = YES"
        else
            echo "${VAR}_SITE = \$(call github,${repo%%/*},${repo#*/},\$(${VAR}_VERSION))"
        fi
        echo "${VAR}_LICENSE = $lic"
        echo
        if [ "$mk" = cmake ]; then
            echo "${VAR}_CONF_OPTS = $vars"
            echo "define ${VAR}_INSTALL_TARGET_CMDS"
            echo "	\$(INSTALL) -D -m 0755 \$\$(find \$(@D) -name $so | head -n 1) \$(TARGET_DIR)/app0/sce_module/lume_$arq.prx"
            echo "endef"
            echo
            echo "\$(eval \$(cmake-package))"
        else
            echo "define ${VAR}_BUILD_CMDS"
            echo "	\$(TARGET_MAKE_ENV) \$(TARGET_CONFIGURE_OPTS) \$(MAKE) -C \$(@D)/$pasta -f $mk platform=unix $vars"
            echo "endef"
            echo
            echo "define ${VAR}_INSTALL_TARGET_CMDS"
            echo "	\$(INSTALL) -D -m 0755 \$(@D)/$pasta/$so \$(TARGET_DIR)/app0/sce_module/lume_$arq.prx"
            echo "endef"
            echo
            echo "\$(eval \$(generic-package))"
        fi
    } > "$dir/$pkg.mk"
    echo "source \"\$BR2_EXTERNAL_LUME_PATH/package/$pkg/Config.in\"" >> "$EXT/Config.in"
done

# Pacotes escritos à mão que não são emuladores (Modo TV: spotifyd, uxplay, scrcpy, lume-adb...): toda pasta de
# package/ com Config.in, fora o Lume e os emuladores, entra na lista (sem isto este script apagaria essas linhas)
for d in "$EXT"/package/*/; do
    n=$(basename "$d")
    case "$n" in lume|lume-core-*) continue ;; esac
    [ -f "$d/Config.in" ] && echo "source \"\$BR2_EXTERNAL_LUME_PATH/package/$n/Config.in\"" >> "$EXT/Config.in"
done
exit 0
