#!/bin/sh
# lume-parear-controle com um Bluetooth de mentira. Uso: teste-controles.sh PASTA_TEMPORARIA
set -u
AQUI=$(cd "$(dirname "$0")" && pwd); P="$AQUI/../../buildroot/overlay/usr/bin/lume-parear-controle"
FALSO=$1; export FALSO; M=AA:BB:CC:00:00:01
zera() { rm -rf "$FALSO"; mkdir -p "$FALSO/bat/sony_controller_battery_aa:bb:cc:00:00:01"; cp "$AQUI/bluetoothctl" "$FALSO/bt"; chmod +x "$FALSO/bt"; : > "$FALSO/entradas"; echo "$1" > "$FALSO/modo"; }
p() { LUME_BLUETOOTHCTL="$FALSO/bt" LUME_BT_ENTRADAS="$FALSO/entradas" LUME_BT_BATERIA="$FALSO/bat" LUME_BT_ESPERA=0 sh "$P" "$@"; }
conta() { grep -c "^$1" "$FALSO/pedidos"; }
zera normal; p procurar 8 > /dev/null; echo "novo: $? pareou=$(conta pair) fone=$(grep -c 'pair AA:BB:CC:00:00:02' "$FALSO/pedidos")"
echo 45 > "$FALSO/bat/sony_controller_battery_aa:bb:cc:00:00:01/capacity"; echo "lista: $(p lista | tr '\t' '|')"
p procurar 8 > /dev/null; echo "em uso: $? tirou=$(conta remove)"
: > "$FALSO/entradas"; p procurar 8 > /dev/null; echo "voltou de outro aparelho: $? tirou=$(conta remove) pareou=$(conta pair)"
zera ninguem; touch "$FALSO/par-$M"; p procurar 8 > /dev/null; echo "guardado e desligado: $? tirou=$(conta remove)"; echo "lista: $(p lista | tr '\t' '|')"
zera metade; p 8 > /dev/null; echo "conexao pela metade: $? ligou=$(conta connect)"
zera mudo; p procurar 8 > /dev/null; echo "falta o PS: $? desligou=$(conta disconnect)"
zera recusa; p procurar 8 > /dev/null; echo "recusou: $?"
p esquecer 'x; touch y'; echo "endereco estranho: $? tirou=$(conta remove)"
p esquecer $M; echo "esqueceu: $? tirou=$(conta remove)"
zera sem-placa; p procurar 8 > /dev/null; echo "sem placa: $?"; p lista; echo "sem placa: $?"
