#!/bin/bash
# Pacotes de capas do PS4 e do Bartop: baixar-capas.sh PASTA   (só lê a release "capas"; sem o pacote inteiro a montagem para)
# Enquanto a release não tem o capas-grandes.pak, ele é montado aqui com as capas de 240x320 do desktop.
set -euo pipefail
D=$1; F="$(cd "$(dirname "$0")/../.." && pwd)/desktop/tools/capas-pacote.mjs"; command -v cygpath >/dev/null && F=$(cygpath -m "$F"); mkdir -p "$D"
gh release download capas -p capas.pak -D "$D" --clobber
nomes=$(gh api "repos/${GITHUB_REPOSITORY:?}/releases/tags/capas" --jq '.assets[].name' | tr -d '\r')
if grep -qx capas-grandes.pak <<< "$nomes"; then gh release download capas -p capas-grandes.pak -D "$D" --clobber
else
  mkdir -p capas-tmp; gh release download capas -p capas-desktop.tar -D capas-tmp --clobber; tar -xf capas-tmp/capas-desktop.tar -C capas-tmp
  node "$F" grandes --desktop capas-tmp/capas --pak "$D/capas-grandes.pak"; rm -rf capas-tmp
fi
for f in capas.pak capas-grandes.pak; do node "$F" confere --pak "$D/$f"; done
