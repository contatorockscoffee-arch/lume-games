// 2.6.4: "Apagar do disco" de uma ROM da biblioteca (PS4 e Bartop). Só apaga dentro da pasta de ROMs:
//   raiz/console/arquivo            -> o arquivo (e os irmãos com o mesmo nome: .cue + .bin, .m3u...)
//   raiz/console/pasta/.../arquivo  -> a pasta inteira (ROM extraída de .zip/.7z ou baixada por torrent)
// Recusa caminho fora da raiz, com "..", "." ou "//", e a própria pasta do console.
#pragma once
#include <string.h>

enum { LUME_APAGAR_NAO = 0, LUME_APAGAR_PASTA = 1, LUME_APAGAR_ARQUIVO = 2 };

// alvo recebe o que apagar (a pasta ou o arquivo). Devolve LUME_APAGAR_*.
static inline int lume_rom_alvo_apagar(const char* raiz, const char* path, char* alvo, int cap) {
    if (!raiz || !path || !alvo || cap <= 0) return LUME_APAGAR_NAO;
    alvo[0] = 0; size_t nr = strlen(raiz), np = strlen(path);
    if (!nr || np <= nr + 1 || np >= (size_t)cap || strncmp(path, raiz, nr) || path[nr] != '/') return LUME_APAGAR_NAO;
    const char* rel = path + nr + 1; int partes = 0; const char* fimConsole = 0; const char* fimPasta = 0;
    for (const char* p = rel;;) {
        const char* q = strchr(p, '/'); size_t n = q ? (size_t)(q - p) : strlen(p);
        if (n == 0 || (n == 1 && p[0] == '.') || (n == 2 && p[0] == '.' && p[1] == '.')) return LUME_APAGAR_NAO;
        partes++; if (partes == 1) fimConsole = p + n; else if (partes == 2) fimPasta = p + n;
        if (!q) break; p = q + 1;
    }
    if (partes < 2) return LUME_APAGAR_NAO;
    if (partes == 2) { memcpy(alvo, path, np + 1); return LUME_APAGAR_ARQUIVO; }
    size_t n = (size_t)(fimPasta - path); memcpy(alvo, path, n); alvo[n] = 0; (void)fimConsole;
    return LUME_APAGAR_PASTA;
}
// Mesmo nome sem a extensão: "Jogo (Disco 1).cue" e "Jogo (Disco 1).bin" sim; "Jogo (Disco 2).bin" não.
static inline int lume_rom_mesmo_nome(const char* a, const char* b) {
    const char* pa = strrchr(a, '.'); const char* pb = strrchr(b, '.');
    size_t na = pa ? (size_t)(pa - a) : strlen(a), nb = pb ? (size_t)(pb - b) : strlen(b);
    return na == nb && na > 0 && !strncmp(a, b, na);
}
