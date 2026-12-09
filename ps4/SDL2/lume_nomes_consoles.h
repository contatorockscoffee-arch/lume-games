// Nome de console escrito de qualquer jeito ("Super Nintendo Entertainment System", "Sega Genesis", "mega-drive", "PlayStation 1").
// Compara sem acento, espaço, pontuação e maiúsculas, e sem o fabricante na frente. Sem SDL, para testar sozinho (ps4/tests/test_consoles.sh).
#pragma once
#include <string.h>

// Letras e números em minúsculas; acentos do português viram a letra simples. Devolve o tamanho.
static inline int lume_nome_limpo(const char* s, char* out, int cap) {
    int n = 0;
    for (const unsigned char* p = (const unsigned char*)(s ? s : ""); *p && n < cap - 1; p++) {
        unsigned char c = *p;
        if (c >= 'A' && c <= 'Z') c = (unsigned char)(c + 32);
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) { out[n++] = (char)c; continue; }
        if (c == 0xC2 && p[1] == 0xB2) { out[n++] = '2'; p++; continue; }   // ² (Odyssey²)
        if (c != 0xC3 || !p[1]) continue;
        unsigned char d = (unsigned char)(*++p | 0x20);   // À-Ý e à-ý diferem só neste bit
        char l = d >= 0xA0 && d <= 0xA5 ? 'a' : d == 0xA7 ? 'c' : d >= 0xA8 && d <= 0xAB ? 'e' : d >= 0xAC && d <= 0xAF ? 'i' : d == 0xB1 ? 'n' : d >= 0xB2 && d <= 0xB6 ? 'o' : d >= 0xB9 && d <= 0xBC ? 'u' : 0;
        if (l) out[n++] = l;
    }
    out[n] = 0; return n;
}
// Nomes por extenso que não saem da tabela de consoles (já limpos) -> pasta do console.
static const char* const LUME_NOMES_CONSOLES[][2] = {
    {"nintendoentertainmentsystem", "nes"}, {"nintendinho", "nes"}, {"nintendo8bits", "nes"}, {"familycomputer", "nes"},
    {"supernintendoentertainmentsystem", "snes"}, {"supernes", "snes"}, {"supernintendofamicom", "snes"},
    {"megadrivegenesis", "megadrive"}, {"genesismegadrive", "megadrive"}, {"segacdmegacd", "segacd"}, {"megacdsegacd", "segacd"},
    {"playstation1", "ps1"}, {"ps", "ps1"}, {"psx", "ps1"}, {"playstationone", "ps1"}, {"play1", "ps1"}, {"play2", "ps2"},
    {"ultra64", "n64"}, {"dualscreen", "nds"}, {"gameboyadv", "gba"}, {"gameboycolour", "gbc"},
    {"turbografxcd", "pcenginecd"}, {"turbografx16", "pcengine"}, {"pcengineturbografx16", "pcengine"}, {"fliperama", "arcade"},
    {"neogeoaes", "fbneo"}, {"neogeomvs", "fbneo"}, {"finalburnneo", "fbneo"}, {"finalburnalpha", "fbneo"},
    {"atarivcs", "atari2600"}, {"commodoreamiga", "amiga"}, {"spectrum48k", "zxspectrum"}, {"odyssey2", "o2em"},
};
static inline const char* lume_console_por_extenso(const char* limpo) {
    static const char* const MARCAS[] = {"", "nintendo", "sega", "sony", "nec", "snk", "bandai", "commodore", "sinclair", "microsoft", "console"};
    for (unsigned m = 0; m < sizeof MARCAS / sizeof *MARCAS; m++) {
        size_t k = strlen(MARCAS[m]); if (strncmp(limpo, MARCAS[m], k)) continue;
        for (unsigned i = 0; i < sizeof LUME_NOMES_CONSOLES / sizeof *LUME_NOMES_CONSOLES; i++) if (!strcmp(limpo + k, LUME_NOMES_CONSOLES[i][0])) return LUME_NOMES_CONSOLES[i][1];
    }
    return 0;
}
// "a" (já limpo) é este nome da tabela? Aceita o fabricante na frente de um dos dois ("Sega Saturn" = "Saturn").
static inline int lume_nome_igual(const char* limpo, const char* nome) {
    static const char* const MARCAS[] = {"nintendo", "sega", "sony", "nec", "snk", "bandai", "atari", "commodore", "sinclair", "microsoft", "coleco", "mattel", "magnavox", "gce"};
    char b[96]; if (!lume_nome_limpo(nome, b, sizeof b)) return 0;
    if (!strcmp(limpo, b)) return 1;
    for (unsigned m = 0; m < sizeof MARCAS / sizeof *MARCAS; m++) {
        size_t k = strlen(MARCAS[m]);
        if (!strncmp(limpo, MARCAS[m], k) && strlen(limpo) > k + 1 && !strcmp(limpo + k, b)) return 1;
        if (!strncmp(b, MARCAS[m], k) && strlen(b) > k + 3 && strlen(limpo) > 3 && !strcmp(b + k, limpo)) return 1;
    }
    return 0;
}
// O mesmo, numa lista separada por "|".
static inline int lume_nome_na_lista(const char* limpo, const char* lista) {
    char um[96];
    for (const char* p = lista ? lista : ""; *p;) {
        const char* e = strchr(p, '|'); size_t k = e ? (size_t)(e - p) : strlen(p);
        if (k && k < sizeof um) { memcpy(um, p, k); um[k] = 0; if (lume_nome_igual(limpo, um)) return 1; }
        if (!e) break; p = e + 1;
    }
    return 0;
}
