#!/usr/bin/env bash
# Mantém só as MANTER versões mais novas de cada app (ps4-v*, desktop-v* e bartop-v*) e apaga o resto (release + tag).
# Nunca toca em desktop-latest (canal de atualização do desktop) nem nos kits (kit-*).
# Uso: limpar-versoes.sh [ps4|desktop|bartop|todos]   (MANTER=2 por padrão)
set -euo pipefail
MANTER="${MANTER:-2}"
ALVO="${1:-todos}"
REPO="${GITHUB_REPOSITORY:-contatorockscoffee-arch/lume-games}"
tags=$(gh release list -R "$REPO" -L 1000 --json tagName -q '.[].tagName')
for app in ps4 desktop bartop; do
  [[ "$ALVO" == todos || "$ALVO" == "$app" ]] || continue
  versoes=$(grep -E "^${app}-v[0-9]+\.[0-9]+\.[0-9]+$" <<<"$tags" | sed "s/^${app}-v//" | sort -V -r || true)
  velhas=$(tail -n +$((MANTER + 1)) <<<"$versoes")
  echo "$app: mantém $(head -n "$MANTER" <<<"$versoes" | tr '\n' ' ')"
  for v in $velhas; do
    [[ -n "$v" ]] || continue
    echo "$app: apagando ${app}-v$v"
    gh release delete "${app}-v$v" -R "$REPO" --cleanup-tag -y
  done
done
