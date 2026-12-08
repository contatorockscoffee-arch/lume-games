#!/bin/sh
# lume-wifi com um connman de mentira (redes e senha inventadas). Uso: teste-wifi.sh PASTA_TEMPORARIA
set -u
AQUI=$(cd "$(dirname "$0")" && pwd); W="$AQUI/../../buildroot/overlay/usr/bin/lume-wifi"
FALSO=$1; export FALSO; mkdir -p "$FALSO"; cp "$AQUI/connmanctl" "$FALSO/cm"; chmod +x "$FALSO/cm"
w() { LUME_CONNMANCTL="$FALSO/cm" LUME_CONNMAN_DIR="$FALSO" LUME_WIFI_ESPERA=2 sh "$W" "$@"; }
C=wifi_aabbccddeeff_43617361_managed_psk; P=wifi_aabbccddeeff_5072616361_managed_none
touch "$FALSO/acordando"                                                   # a primeira busca falha: tenta de novo
echo "lista: $(w lista | tr '\t\n' '|;')"
echo "estado: $(w estado)"
echo errada123 | w conectar $C; echo "senha errada: $? guardou=$(ls "$FALSO" | grep -c config)"
rm -f "$FALSO/ligando"; printf '%s\n' 'a\b senha#1' | w conectar $C; echo "senha certa: $? dono=$(stat -c %a "$FALSO/lume-43617361.config")"
echo "estado: $(w estado)"
echo "lista: $(w lista | head -n 1 | tr '\t' '|')"
echo | w conectar $P; echo "sem resposta: $?"
echo x | w conectar 'wifi_a;touch /tmp/x_b_managed_psk'; echo "id estranho: $?"
echo x | w conectar wifi_aabbccddeeff_00_managed_psk; echo "sumiu: $?"
w esquecer $C; echo "esqueceu: $(ls "$FALSO" | grep -c config) $(tail -n 1 "$FALSO/pedidos")"
grep -c 'senha#1\|errada123' "$FALSO/pedidos"                              # a senha nunca vai na linha de comando
touch "$FALSO/sem-placa"; w lista; echo "sem placa: $? $(w estado)"
