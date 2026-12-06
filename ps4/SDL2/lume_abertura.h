// Abertura original do console (logo do PlayStation, do Game Boy, da Sega...). Ligada por padrão; desliga no menu do
// jogo ("Abertura do console") e vale na próxima vez que o jogo abrir. Quem mostra a abertura é a BIOS original, que não
// vem no Lume: sem o arquivo em /data/lume/bios o jogo abre direto. Exceção: o emulador do Jaguar já traz a dele.
// Saturn, Mega CD, PC Engine CD e outros não estão aqui: com a BIOS deles a abertura sempre aparece.
#pragma once
#include <dirent.h>
#include "lume_console.h"

typedef struct { const char* console; const char* chave; const char* liga; const char* desliga; const char* bios; } LumeAbertura;
// bios: arquivos aceitos, separados por "|" ("scph*" = começa com scph); "" = não precisa.
static const LumeAbertura LUME_ABERTURAS[] = {
    {"ps1", "pcsx_rearmed_show_bios_bootlogo", "enabled_no_pcsx", "disabled", "scph*|ps1_rom.bin|psxonpsp660.bin"},
    {"gb", "gambatte_gb_bootloader", "enabled", "disabled", "gb_bios.bin|gbc_bios.bin"},   // jogo de GB com modo Color usa a do Color
    {"gbc", "gambatte_gb_bootloader", "enabled", "disabled", "gbc_bios.bin"},
    {"gba", "mgba_skip_bios", "OFF", "ON", "gba_bios.bin"},
    {"megadrive", "genesis_plus_gx_bios", "enabled", "disabled", "bios_MD.bin"},
    {"mastersystem", "genesis_plus_gx_bios", "enabled", "disabled", "bios_U.sms|bios_E.sms|bios_J.sms"},
    {"gamegear", "genesis_plus_gx_bios", "enabled", "disabled", "bios.gg"},
    {"jaguar", "virtualjaguar_bios", "enabled", "disabled", ""},
};
static inline const LumeAbertura* lume_abertura(const char* console) {
    for (unsigned i = 0; i < sizeof LUME_ABERTURAS / sizeof LUME_ABERTURAS[0]; i++) if (!strcmp(LUME_ABERTURAS[i].console, console)) return &LUME_ABERTURAS[i];
    return NULL;
}
static inline int lume_abertura_tem_bios(const LumeAbertura* a, const char* pasta) {
    if (!a->bios[0]) return 1;
    for (const char* p = a->bios; *p;) {
        size_t n = strcspn(p, "|"); char nome[64]; snprintf(nome, sizeof nome, "%.*s", (int)n, p);
        if (n && nome[n - 1] == '*') {
            DIR* d = opendir(pasta); struct dirent* e; int achou = 0;
            while (d && !achou && (e = readdir(d))) achou = !strncasecmp(e->d_name, nome, n - 1);
            if (d) closedir(d);
            if (achou) return 1;
        } else if (lume_console_tem(pasta, nome)) return 1;
        p += n; if (*p) p++;
    }
    return 0;
}
// Valor que o emulador recebe quando a BIOS falta; NULL = vale a escolha. O Mega Drive trava se a abertura for ligada
// sem o arquivo: a placa de vídeo dele fica bloqueada esperando a BIOS.
static inline const char* lume_abertura_forca(const char* console, const char* chave, const char* pasta) {
    const LumeAbertura* a = lume_abertura(console);
    return a && !strcmp(a->chave, chave) && !lume_abertura_tem_bios(a, pasta) ? a->desliga : NULL;
}
