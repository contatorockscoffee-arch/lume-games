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
# Um .zip de verdade do jeito que o stb recusava: ROM inventada de 1741 bytes, deflate no nível 9 (zlib do Node).
# O fluxo termina com menos de 16 bits para o último código, e o stb 2.28 dava "bad huffman code" sem nem ler o fim.
echo "UEsDBBQAAgAIAAAAAACi1AiZSwUAAM0GAAARAAAAcm9tLWludmVudGFkYS5zZmNNlHtwD1cUxxFN4hFGE4/053HiFVKdRpJhyk+4nT1ide9dds9dDSWeFR1Rj3jT6ms8UhPaaDpUS1NKRFBDiFdMxSSRikiCySCICkKEarUldO4mafv3d875fr+fc3cNybFZD7Tjca5lSvAkp+D9hOq/mHNScjxBaBNmZJscwro5kwSdODWgXJdcH9FGCfl7YzygCyeiM4VqYWDIzIr+lGMTQm+Ty0MiF28Q09i3xqt98Dhhq8UIlslhRi8Hv84VWvXYI+c4wpC+asIyJ1bpwkFBrIAlG5IPAQO3EqY/MaOSdOFcEed2AQNjAUfY3u8kpYJVt+kVXaSnfxhXXsRg42t7EOgd27Mk1jJj19WvKtPMJEN2QaDHNo2Av01+XvdfihW+m8cWN6+VT7CA0CGEXqYEXWxEQefT2dBajWNACdr0uop7RLccXK56vOe9JhH2tbMJl6oerkdwhMbQkByTCD2E88b99q6TdzIIY9QEKAEIm9BMsMzKNrroglNohsZuusLv2MptPhf0u+HHBHmmMuhxfQsOoU52IfpaLXMhQQxWSLQEd9Xgsuf22/UQy4QT5kdMe5BjrOWYdgl9COFFYyqq2OgFQ967C3loj0ewOvAxuuiNp5pFcJY/Rdbhtq5oRyHcN3nYMDURxDTWrDTSjWsT9rT8wkEXHfHSR0y7uNooahBcJKBvd1DM71rNwMh5ikApNj0Ay4yKuqcXuXHrmw8g7B4brTxAFzMbhZqCgmeEn9L1cWpVXLRTIR64QsGIQOUxsyNYz/dBU5UKNzasak47ZtOvOZbJB7kFuzHts+ocuek7SEb7Z1xlmcNghZjYqdj1OC0jVNwMigfL3Az6lakN5pMCeZq3ThUcbpkBB3RRcfd4gWver7E5xL1RD1FmuoKXI2QqocRupBvOzjJYUR2JAXGzQqgQSptz0Ls722a5Hj0lL7s9G+2nCJ292VP19T22tiKWxdqGqJtX/TJ9Eb5wIYZsb92AZD3/HKiH7z0Ey68YFrUtJEH+Ggv4aAxH+Gag/cgPYqrXQKJwdouD8Rq7rJBwQrtFyVXL5MO5cNBawrRCMO7kIlCGfav+lej5Dn5FTMtwIe6fnacKRhG/oQvnmUheoLGmk2VAQ/NyH5MXuwUr92sM/FXcm7iF0MhubB7ItCzYMIUXwmm08xACTA6OcEaKqIHBsRAjz2AWkd3ixBbLbJJaJkZBdH92kYGxi2+b/gnatehjZburEkQdmzMNDLlDmXe7UnrV+lIJISjarzhTV+krqT0Q3qQsWGhyGCkc/IBqNAb9P/73UJY/h3U1QdhJQdxjHCtCeIGRg86CZS4CTzsHN1xgT+vAkFcRJmATwsMKSahwbov3WRy7Y6SqVaNsOgqWefqSKtiEmPbmZKOUI0SiPXoYWFOWzeHDHfRJzCpfCMaEQISdxXOpgW79/+pldsmQ3L8xlSt40UOJ6rS7OcKYPxSrcyaP1ievxJbqMbSeK0vwyULvPHfikFp1XxDbwnJyJEd59HKoK8S7Hg+Cl2rLwfixI77U5uH3/5kfFte8GvvJkLwWqMsaSin7YdFZ0IMcFF+M1nzVzdf5ECZKTFQTmpiOglJr9vYxWmathHN37NURtMFddQBFGtNYWpXkGyAYbeoV6p1RpDx8Hj9yn2h7Hv3nBJymzDs8Az3JQRGVrzGYs58jDK1vPoNDWmfnZPjFvhobf0uuRhishMFnlIePw2/RYo3BsWUKu2cVYbpl8ht+8x2c9Vaqxg4aIaU4izJtegjWc5XqvKK7k4Gxllf+n27KCPdztqFK8niTLoQF4mPrMgf9H1BLAQIUABQAAgAIAAAAAACi1AiZSwUAAM0GAAARAAAAAAAAAAAAAAAAAAAAAAByb20taW52ZW50YWRhLnNmY1BLBQYAAAAAAQABAD8AAAB6BQAAAAA=" | base64 -d > fim-curto.zip
echo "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" | base64 -d > fim-curto.sfc
L="fim-curto.sfc fim-curto.zip $L"
./t $L
