// Ajustes que dependem do console, quando o mesmo emulador atende mais de um.
#pragma once
#include <stdio.h>
#include <string.h>
#include <strings.h>

static inline int lume_console_tem(const char* pasta, const char* arquivo) {
    char p[400]; snprintf(p, sizeof p, "%s/%s", pasta, arquivo);
    FILE* f = fopen(p, "rb"); if (f) fclose(f);
    return f != NULL;
}

// Valor inicial de uma opção do emulador neste console (o usuário ainda pode trocar); NULL = o padrão do emulador.
// MSX: o emulador começa como MSX2+ e, sem a BIOS dele, fica com a tela preta. Se só há a do MSX1, usa o MSX1.
static inline const char* lume_console_opcao(const char* console, const char* chave, const char* bios) {
    if (!strcmp(console, "msx") && !strcmp(chave, "fmsx_mode") && lume_console_tem(bios, "MSX.ROM")
        && !(lume_console_tem(bios, "MSX2P.ROM") && lume_console_tem(bios, "MSX2PEXT.ROM"))) return "MSX1";
    return NULL;
}

// Atari 5200: o mesmo emulador roda o computador Atari 800, e um .bin que ele não conhece abre no computador.
// Com o nome terminado em .a52 ele sempre usa o 5200.
static inline int lume_console_vira_a52(const char* console, const char* arquivo) {
    const char* e = strrchr(arquivo, '.');
    return !strcmp(console, "atari5200") && (!e || strcasecmp(e, ".a52"));
}
