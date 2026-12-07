// ROM da Loja com link de torrent: antes ia para o cliente de links comuns, que tentava para sempre.
// Arquivos e links inventados. Uso: teste-rom-torrent PASTA_VAZIA
#include <stdlib.h>
#include <string>
#include "lume_rom_fonte.h"
static std::string T;
static void arq(const std::string& p, int n) { FILE* f = fopen((T + p).c_str(), "wb"); if (!f) exit(2); for (int i = 0; i < n; i++) fputc('x', f); fclose(f); }
static void pasta(const std::string& p) { mkdir((T + p).c_str(), 0777); }
static int aceita(const char* f, void* exts) { const char* e = strrchr(f, '.'); return e && strstr((const char*)exts, (std::string(e + 1) + "|").c_str()) != nullptr; }
static void guarda(const char* caso, const char* raiz, const char* exts) {
    char j[320] = ""; const char* e = lume_rom_guardar((T + raiz).c_str(), (T + "/roms").c_str(), aceita, (void*)exts, j, sizeof j);
    struct stat st; bool ok = !e && stat(j, &st) == 0 && stat((T + raiz).c_str(), &st) != 0;
    printf("%s=%s\n", caso, e ? e : ok ? j + T.size() : "sumiu");
}
int main(int, char** v) {
    T = v[1]; pasta("/bt"); pasta("/roms");
    printf("fontes=%d%d%d%d%d\n", lume_rom_fonte("https://example.com/a.zip"), lume_rom_fonte("magnet:?xt=urn:btih:0000000000000000000000000000000000000000"),
           lume_rom_fonte("/data/teste.torrent"), lume_rom_fonte("ftp://example.com/a.zip"), lume_rom_fonte(""));
    arq("/bt/Jogo Teste.sfc", 10); guarda("arquivo", "/bt/Jogo Teste.sfc", "sfc|");
    arq("/bt/Jogo Teste.sfc", 10); guarda("repetido", "/bt/Jogo Teste.sfc", "sfc|");
    pasta("/bt/Disco"); arq("/bt/Disco/b.bin", 90); arq("/bt/Disco/b.cue", 2); arq("/bt/Disco/a.cue", 1); arq("/bt/Disco/leia.txt", 99);
    guarda("cue", "/bt/Disco", "cue|bin|");
    struct stat st; printf("faixa_junto=%d\n", stat((T + "/roms/Disco/b.bin").c_str(), &st) == 0);
    pasta("/bt/Sub"); pasta("/bt/Sub/x"); arq("/bt/Sub/x/menor.iso", 5); arq("/bt/Sub/x/maior.iso", 50); guarda("maior", "/bt/Sub", "iso|");
    pasta("/bt/Zip"); arq("/bt/Zip/j.zip", 5); guarda("zip", "/bt/Zip", "iso|");
    pasta("/bt/Nada"); arq("/bt/Nada/leia.txt", 5); guarda("nada", "/bt/Nada", "iso|");
    printf("nada_ficou=%d\n", stat((T + "/bt/Nada/leia.txt").c_str(), &st) == 0);
}
