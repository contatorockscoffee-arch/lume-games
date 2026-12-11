#!/bin/sh
# Jogo em .zip abre no emulador: a ROM de dentro sai inteira do deflate (lume_inflate_cru, usado em lume_retro.cpp).
# Os .zip de ROM costumam vir do TorrentZip (zlib no 9), do 7-Zip ou do zip no máximo; o inflate do stb_image recusava parte deles
# ("Não deu para abrir o .zip (precisa ter a ROM dentro, sem senha)" com um .zip perfeito).
# ROMs inventadas: blocos repetidos (como gráficos de cartucho) misturados com bytes ao acaso, de tamanhos variados.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
command -v 7z > /dev/null && [ -f /usr/include/stb/stb_image.h ] || { sudo apt-get update > /dev/null; sudo apt-get install -y --no-install-recommends p7zip-full libstb-dev zip > /dev/null; }
printf '#define STB_IMAGE_IMPLEMENTATION\n#define STBI_ONLY_PNG\n#include <stb/stb_image.h>\n' > "$T/stb.c"
cat > "$T/t.c" <<'C'
#include "lume_unzip.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
static uint8_t* le(const char* c, size_t* n) { FILE* f = fopen(c, "rb"); if (!f) return NULL; fseek(f, 0, SEEK_END); *n = ftell(f); fseek(f, 0, SEEK_SET); uint8_t* b = malloc(*n); fread(b, 1, *n, f); fclose(f); return b; }
static uint32_t r32(const uint8_t* p) { return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }
static uint16_t r16(const uint8_t* p) { return p[0] | p[1] << 8; }
int main(int argc, char** argv) {   // pares: <rom> <zip>
    int falhas = 0, total = 0;
    for (int a = 1; a + 1 < argc; a += 2) {
        size_t nr, nz; uint8_t* rom = le(argv[a], &nr); uint8_t* z = le(argv[a + 1], &nz); total++;
        size_t e = nz - 22; while (e > 0 && r32(z + e) != 0x06054b50) e--;
        const uint8_t* c = z + r32(z + e + 16); uint32_t cs = r32(c + 20), us = r32(c + 24), lho = r32(c + 42);
        size_t dado = lho + 30 + r16(z + lho + 26) + r16(z + lho + 28); size_t sai = 0;
        uint8_t* b = r16(c + 10) == 8 ? lume_inflate_cru(z + dado, cs, us, &sai) : NULL;
        if (!b || sai != nr || memcmp(b, rom, nr)) { printf("FALHOU: %s (%zu bytes) não saiu inteiro do zip\n", argv[a + 1] + (strrchr(argv[a + 1], '/') ? strrchr(argv[a + 1], '/') - argv[a + 1] + 1 : 0), nr); falhas++; }
        free(b); free(rom); free(z);
    }
    printf("%d de %d .zip abriram\n", total - falhas, total);
    return falhas ? 1 : 0;
}
C
cc -O1 -g -w -I "$P/SDL2" -o "$T/t" "$T/t.c" "$P/SDL2/lume_unzip.c" "$T/stb.c" -lm
cd "$T"; L=""
for i in $(seq 1 40); do
    k=$(( (i % 8 + 1) * 131072 + i * 4096 ))   # de 128 KB a ~1,2 MB
    perl -e 'srand($ARGV[0]); my $n=$ARGV[1]; my $o=""; my @t=map { join("", map { chr(int(rand(256))) } 1..32) } 1..64;
             while (length($o) < $n) { my $r=rand(); if ($r < 0.55) { $o .= $t[int(rand(64))] x (1+int(rand(6))) } elsif ($r < 0.8) { $o .= chr(0) x int(rand(300)) } else { $o .= join("", map { chr(int(rand(256))) } 1..int(rand(200))) } }
             print substr($o, 0, $n);' "$i" "$k" > "rom$i.sfc"
    7z a -tzip -mx=9 "7z-$i.zip" "rom$i.sfc" > /dev/null
    zip -q -9 "zip-$i.zip" "rom$i.sfc"
    # zlib no nível 9 (como o TorrentZip, que faz boa parte dos .zip de ROM)
    python3 -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED,compresslevel=9); z.write(sys.argv[2]); z.close()" "zl-$i.zip" "rom$i.sfc"
    L="$L rom$i.sfc 7z-$i.zip rom$i.sfc zip-$i.zip rom$i.sfc zl-$i.zip"
done
# muitas ROMs pequenas com zlib no 9: o fim do fluxo cai em todo tipo de posição (o erro do stb dependia disso)
python3 - <<PY
import random, zipfile
random.seed(7)
for i in range(400):
    n = random.randint(2000, 90000); t = [bytes(random.randrange(256) for _ in range(32)) for _ in range(16)]; o = bytearray()
    while len(o) < n:
        r = random.random()
        if r < 0.5: o += random.choice(t) * random.randint(1, 5)
        elif r < 0.7: o += bytes([random.choice((0, 255))]) * random.randint(1, 400)
        else: o += bytes(random.randrange(256) for _ in range(random.randint(1, 120)))
    o = o[:n]
    if i % 3 == 0: o += bytes([255]) * random.randint(1, 3000)   # enchimento no fim, como nas ROMs
    open("p%d.sfc" % i, "wb").write(o)
    z = zipfile.ZipFile("p%d.zip" % i, "w", zipfile.ZIP_DEFLATED, compresslevel=9); z.write("p%d.sfc" % i); z.close()
PY
for i in $(seq 0 399); do L="$L p$i.sfc p$i.zip"; done
./t $L
