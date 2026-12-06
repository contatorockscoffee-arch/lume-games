// Abertura do console: ligada só com a BIOS no lugar (arquivos inventados na pasta "bios").
#include "lume_abertura.h"
#include <string>
static void cria(const char* n) { FILE* f = fopen((std::string("bios/") + n).c_str(), "wb"); fputc(1, f); fclose(f); }
static void mostra(const char* quando) {
    printf("%s:", quando);
    for (const LumeAbertura& a : LUME_ABERTURAS) { const char* f = lume_abertura_forca(a.console, a.chave, "bios"); printf(" %s=%s", a.console, f ? f : "escolha"); }
    printf("\n");
}
int main() {
    mostra("sem bios");
    cria("SCPH9999.BIN"); cria("gbc_bios.bin"); cria("bios_MD.bin"); cria("bios_E.sms");
    mostra("com algumas");
    printf("outros: snes=%d opcao=%d\n", lume_abertura("snes") != NULL, lume_abertura_forca("megadrive", "genesis_plus_gx_region_detect", "vazia") != NULL);
}
