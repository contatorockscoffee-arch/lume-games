#!/bin/sh
# Confere que um binário não tem AVX (o Pentium G2030 não tem) fora das rotinas que só rodam quando a CPU tem.
# Uso: sh sem-avx.sh ARQUIVO        (roda objdump -d; use o .so SEM strip, para ter o nome das funções)
#      sh sem-avx.sh - < desmontagem (lê a saída do objdump -d; usado no teste)
# Liberadas: as somas de verificação do libretro-common (CRC32 com VPCLMULQDQ, Adler com AVX2/AVX-512), que
# usam __attribute__((target)) e só são chamadas depois de cpu_features_get() confirmar a instrução.
# E o LzFind_SaturSub_256 do LZMA SDK (7-Zip, no PicoDrive), escolhido só se CPU_IsSupported_AVX2().
set -u
LIBERADAS='^(crc32_vpclmul|crc32_fold64|crc_msb_vpclmul|rd_adler_blocks32|rd_adler_blocks64|LzFind_SaturSub_256)([.].*)?$'

if [ "${1:-}" = "-" ]; then cat; else objdump -d "$1"; fi | awk -v lib="$LIBERADAS" '
    /^[0-9a-f]+ <.*>:$/ { f = $0; sub(/^[0-9a-f]+ </, "", f); sub(/>:$/, "", f); next }
    /\t(v[a-z0-9]+)[ \t]+.*%[xyz]mm/ { if (f !~ lib) ruins[f] = 1; else ok[f] = 1 }
    END {
        for (n in ok) print "liberada (escolhida em tempo de execução): " n
        r = 0; for (n in ruins) { print "AVX em " n; r = 1 }
        exit r
    }'
