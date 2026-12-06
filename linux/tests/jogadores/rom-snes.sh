#!/bin/sh
# ROM inventada de Super Nintendo (32 KB, só fica parada), com o título que faz o emulador aceitar o multitap.
# Uso: rom-snes.sh SAIDA.sfc
set -eu
Z() { head -c "$1" /dev/zero; }
{ printf '\200\376'; Z 32702                       # 8000: BRA $8000
  printf 'SUPER BOMBERMAN TESTE'                   # 7FC0: título (21 letras)
  printf '\040\000\005\000\001\000\000\377\377\000\000'   # 7FD5: LoROM, 32 KB; soma 0000 e complemento FFFF
  Z 28; printf '\000\200'; Z 2; } > "$1"           # 7FFC: começa em $8000
