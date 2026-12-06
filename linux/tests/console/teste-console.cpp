// Ajustes por console (dados inventados): modo do MSX conforme as BIOS que existem e .bin do Atari 5200.
#include "lume_console.h"
#include <string>
static void cria(const char* n) { FILE* f = fopen((std::string("bios/") + n).c_str(), "wb"); fputc(1, f); fclose(f); }
static const char* op(const char* c, const char* k) { const char* v = lume_console_opcao(c, k, "bios"); return v ? v : "padrao"; }
int main() {
    printf("sem bios: %s\n", op("msx", "fmsx_mode"));
    cria("MSX.ROM");
    printf("so a do MSX1: msx=%s", op("msx", "fmsx_mode")); printf(" msx2=%s", op("msx2", "fmsx_mode")); printf(" outra=%s\n", op("msx", "fmsx_hires"));
    cria("MSX2P.ROM"); cria("MSX2PEXT.ROM");
    printf("com a do MSX2+: %s\n", op("msx", "fmsx_mode"));
    printf("a52: bin=%d a52=%d A52=%d atari800=%d\n", lume_console_vira_a52("atari5200", "/x/Jogo 2.5.bin"), lume_console_vira_a52("atari5200", "/x/Jogo.a52"),
        lume_console_vira_a52("atari5200", "/x/JOGO.A52"), lume_console_vira_a52("atari800", "/x/Jogo.bin"));
}
