// 2.5.0: Loja de compactados (.zip/.7z de PS4). Regras puras, sem rede nem disco, testadas no PC
// (ps4/tests/test_compactados.c). Quem baixa e extrai é o main.cpp (downloadComp).
#pragma once
#include <stdio.h>
#include <string.h>

#define LUME_COMP_DIR "lume-compactados"   // dentro da pasta de PKG

// Nome a gravar: "lume-compactados/<arquivo>". Usa o nome da lista; sem ele, o fim do link (sem ?query/#).
// Tira o que o sistema de arquivos não aceita e nunca deixa subir de pasta.
static inline void lume_comp_nome(const char* arquivo, const char* url, char* out, int n) {
    char tail[300] = "";
    const char* src = arquivo;
    if (!src || !*src) {
        const char* u = url ? url : ""; const char* s = strrchr(u, '/'); s = s ? s + 1 : u;
        int k = 0; while (s[k] && s[k] != '?' && s[k] != '#' && k < (int)sizeof tail - 1) { tail[k] = s[k]; k++; } tail[k] = 0;
        src = tail;
    }
    char base[130]; int k = 0;
    for (const char* p = src; *p && k < 120; p++) {
        unsigned char c = (unsigned char)*p;
        if (c < 32 || c == '/' || c == '\\' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|' || c == '%') c = '_';
        base[k++] = (char)c;
    }
    base[k] = 0;
    while (k && (base[k - 1] == '.' || base[k - 1] == ' ')) base[--k] = 0;   // "..", "." e ponto/espaço no fim
    if (!k) snprintf(base, sizeof base, "compactado");
    snprintf(out, n, LUME_COMP_DIR "/%s", base);
}

// Item da fila que ainda é um compactado (depois de extrair, "file" vira o nome do PKG).
static inline int lume_comp_eh(const char* file) { return file && !strncmp(file, LUME_COMP_DIR "/", sizeof LUME_COMP_DIR); }

// Formato pelos primeiros bytes (o nome pode mentir): 1 = .7z, 2 = .zip, 0 = outro (.rar, página de erro…).
static inline int lume_comp_formato(const unsigned char* b, int n) {
    if (n >= 6 && b[0] == '7' && b[1] == 'z' && b[2] == 0xBC && b[3] == 0xAF && b[4] == 0x27 && b[5] == 0x1C) return 1;
    if (n >= 4 && b[0] == 'P' && b[1] == 'K' && b[2] == 3 && b[3] == 4) return 2;
    return 0;
}
