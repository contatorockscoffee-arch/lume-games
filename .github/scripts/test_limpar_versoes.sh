#!/usr/bin/env bash
# Testa limpar-versoes.sh sem rede: um "gh" falso lista tags inventadas e anota o que seria apagado.
set -euo pipefail
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
cat > "$dir/gh" <<'GH'
#!/usr/bin/env bash
if [[ "$1" == release && "$2" == list ]]; then
  printf '%s\n' ps4-v9.0.0 ps4-v9.0.1 desktop-v8.0.0 desktop-v8.0.1 bartop-v7.0.0 bartop-v7.0.1 desktop-latest capas kit-ps4-1 kit-desktop-1
elif [[ "$1" == release && "$2" == delete ]]; then
  echo "$3" >> "$APAGADOS"
fi
GH
chmod +x "$dir/gh"
export APAGADOS="$dir/apagados"; : > "$APAGADOS"
PATH="$dir:$PATH" bash "$(dirname "$0")/limpar-versoes.sh" todos >/dev/null
esperado=$(printf '%s\n' bartop-v7.0.0 desktop-v8.0.0 ps4-v9.0.0)
obtido=$(sort "$APAGADOS")
if [[ "$obtido" != "$esperado" ]]; then
  echo "FALHOU: esperava apagar só as 3 versões velhas, apagou:"; echo "$obtido"; exit 1
fi
echo "ok: fica só a versão mais nova de cada app; desktop-latest, capas e kits intactos"
