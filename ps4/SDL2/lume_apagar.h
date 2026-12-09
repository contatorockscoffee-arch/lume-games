// 2.6.4: "Apagar do disco" de uma ROM da biblioteca (PS4 e Bartop). Só apaga dentro da pasta de ROMs:
//   raiz/console/arquivo            -> o arquivo (e os irmãos com o mesmo nome: .cue + .bin, .m3u...)
//   raiz/console/pasta/.../arquivo  -> a pasta inteira (ROM extraída de .zip/.7z ou baixada por torrent)
// Recusa caminho fora da raiz, com "..", "." ou "//", e a própria pasta do console.
#pragma once
#include <string.h>

// 2.6.8: jogo que vem com o Lume ("builtin:<pasta>", ex.: Cave Story) não tem arquivo na pasta de ROMs: ESCONDER tira o
// jogo da biblioteca (alvo = a pasta do console), sem apagar nada do disco nem os saves.
enum { LUME_APAGAR_NAO = 0, LUME_APAGAR_PASTA = 1, LUME_APAGAR_ARQUIVO = 2, LUME_APAGAR_ESCONDER = 3 };

// alvo recebe o que apagar (a pasta ou o arquivo). Devolve LUME_APAGAR_*.
static inline int lume_rom_alvo_apagar(const char* raiz, const char* path, char* alvo, int cap) {
    if (!raiz || !path || !alvo || cap <= 0) return LUME_APAGAR_NAO;
    if (!strncmp(path, "builtin:", 8)) {   // só letras minúsculas e números: é o nome de uma pasta de console
        const char* n = path + 8; size_t k = strlen(n); if (!k || k >= (size_t)cap) return LUME_APAGAR_NAO;
        for (size_t i = 0; i < k; i++) if (!((n[i] >= 'a' && n[i] <= 'z') || (n[i] >= '0' && n[i] <= '9'))) return LUME_APAGAR_NAO;
        memcpy(alvo, n, k + 1); return LUME_APAGAR_ESCONDER;
    }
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
// Lista de uma palavra por linha (escondidos.txt): 1 se "item" é uma das linhas (aceita fim de linha do Windows).
static inline int lume_lista_tem(const char* lista, const char* item) {
    if (!lista || !item || !*item) return 0; size_t n = strlen(item);
    for (const char* p = lista; *p;) {
        const char* q = p; while (*q && *q != '\n' && *q != '\r') q++;
        if ((size_t)(q - p) == n && !strncmp(p, item, n)) return 1;
        while (*q == '\n' || *q == '\r') q++; p = q;
    }
    return 0;
}
// Mesmo nome sem a extensão: "Jogo (Disco 1).cue" e "Jogo (Disco 1).bin" sim; "Jogo (Disco 2).bin" não.
static inline int lume_rom_mesmo_nome(const char* a, const char* b) {
    const char* pa = strrchr(a, '.'); const char* pb = strrchr(b, '.');
    size_t na = pa ? (size_t)(pa - a) : strlen(a), nb = pb ? (size_t)(pb - b) : strlen(b);
    return na == nb && na > 0 && !strncmp(a, b, na);
}
