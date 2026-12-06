// Vários jogadores (lume_jogadores.h): que adaptador cada console ganha, o que é ligado em cada porta do emulador e o
// lugar de cada pessoa. O Super Nintendo parava em 4 jogadores: o emulador lê 5, o Lume é que cortava.
#define LUME_LINUX
#include "lume_jogadores.h"
static void nomes(const char* core, const char* pasta) {
    int t = lume_jog_tipo(core, pasta); char b[80]; printf("%s %s:", core, pasta);
    for (int m = 0; m < lume_jog_modos(t); m++) { lume_jog_nome(t, m, b, sizeof b); printf(" [%s]", b); }
    printf(" portas=%d sozinho=%d%d\n", lume_jog_portas(core), lume_jog_liga_sozinho(t, 2), lume_jog_liga_sozinho(t, 3));
}
static void portas(const char* q, int t, int m, int n) { printf("%s%d:", q, m); for (int p = 0; p < n; p++) printf(" %x", lume_jog_aparelho(t, m, p, p < 5)); printf("\n"); }
static const char* op(int t, int m, const char* k) { const char* v = lume_jog_opcao(t, m, k); return v ? v : "-"; }
int main(void) {
    nomes("snes9x2010", "snes"); nomes("pcsx_rearmed", "ps1"); nomes("genesis_plus_gx", "megadrive"); nomes("genesis_plus_gx", "gamegear");
    nomes("fceumm", "nes"); nomes("yabause", "saturn"); nomes("picodrive", "sega32x"); nomes("vice_x64sc", "c64"); nomes("virtualjaguar", "jaguar"); nomes("prboom", "prboom");
    portas("snes", MT_SNES, 0, 2); portas("snes", MT_SNES, 1, 2);
    for (int m = 0; m < 4; m++) portas("md", MT_MD, m, 2);
    for (int m = 0; m < 3; m++) portas("nes", MT_NES, m, 5);
    for (int m = 0; m < 3; m++) { portas("jaguar", MT_JAGUAR, m, 2); for (unsigned p = 0; p < 8; p++) printf("%u ", lume_jog_controle(MT_JAGUAR, m, p)); printf("%u", lume_jog_controle(MT_SNES, 1, 4)); puts(""); }
    portas("saturn", MT_SATURN, 1, 8);
    for (int m = 0; m < 4; m++) printf("ps1=%s ", op(MT_PS1, m, "pcsx_rearmed_multitap"));
    printf("saturn=%s/%s 32x=%s/%s c64=%s/%s outra=%s\n", op(MT_SATURN, 0, "yabause_multitap_port1"), op(MT_SATURN, 1, "yabause_multitap_port2"),
        op(MT_32X, 0, "picodrive_input1"), op(MT_32X, 1, "picodrive_input1"), op(MT_C64, 0, "vice_userport_joytype"), op(MT_C64, 1, "vice_userport_joytype"), op(MT_SNES, 1, "pcsx_rearmed_multitap"));
    // dono do lugar, quem está presente: 1 = jogador 1; o 2 saiu e voltou; o 5 entrou agora; lotado; lotado com um ausente
    int d[4] = {1, 2, 3, -1}, p[4] = {1, 0, 1, 0}, c[4] = {1, 2, 3, 4}, cp[4] = {1, 1, 1, 1};
    printf("lugar=%d %d %d", lume_jog_lugar(d, p, 4, 2), lume_jog_lugar(d, p, 4, 5), lume_jog_lugar(c, cp, 4, 5));
    cp[2] = 0; printf(" %d\n", lume_jog_lugar(c, cp, 4, 5));
    return 0;
}
