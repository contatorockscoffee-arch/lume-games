// Teste dos espaços de "Salvar estado" (2.4.8) no PC, com dados inventados.
// Compilar: clang ps4/tests/test_estados.c -I ps4/SDL2 -o test_estados && ./test_estados
#include "lume_estados.h"
#include <string.h>

static int falhas = 0;
#define CONFERE(c, msg) do { if (!(c)) { printf("FALHOU: %s\n", msg); falhas++; } } while (0)

int main(void) {
    char p[300], l[120];
    const char* base = "/data/lume/states/snes/Jogo Teste (Brasil)";
    lume_state_path(p, sizeof p, base, 1);
    CONFERE(!strcmp(p, "/data/lume/states/snes/Jogo Teste (Brasil).state"), "espaço 1 é o arquivo de antes (estado antigo continua valendo)");
    lume_state_path(p, sizeof p, base, 2);
    CONFERE(!strcmp(p, "/data/lume/states/snes/Jogo Teste (Brasil).state2"), "espaço 2 = .state2 (nome do RetroArch)");
    lume_state_path(p, sizeof p, base, LUME_STATE_SLOTS);
    CONFERE(!strcmp(p, "/data/lume/states/snes/Jogo Teste (Brasil).state9"), "último espaço = .state9");
    lume_state_path(p, sizeof p, base, 0);
    CONFERE(!strcmp(p, "/data/lume/states/snes/Jogo Teste (Brasil).state"), "espaço inválido (0) cai no 1");
    lume_state_path(p, sizeof p, base, LUME_STATE_SLOTS + 1);
    CONFERE(!strcmp(p, "/data/lume/states/snes/Jogo Teste (Brasil).state"), "espaço inválido (10) cai no 1");
    // espaços diferentes nunca caem no mesmo arquivo
    for (int a = 1; a <= LUME_STATE_SLOTS; a++) for (int b = a + 1; b <= LUME_STATE_SLOTS; b++) {
        char pa[300], pb[300]; lume_state_path(pa, sizeof pa, base, a); lume_state_path(pb, sizeof pb, base, b);
        CONFERE(strcmp(pa, pb), "dois espaços com o mesmo arquivo");
    }
    lume_state_label(l, sizeof l, 3, 1, 5, 7, 2026, 9, 4);
    CONFERE(!strcmp(l, "Espaço 3:  05/07/2026  09:04"), "data e hora do espaço");
    lume_state_label(l, sizeof l, 4, 0, 0, 0, 0, 0, 0);
    CONFERE(!strcmp(l, "Espaço 4:  vazio"), "espaço vazio");
    CONFERE(LUME_STATE_SLOTS >= 5, "pelo menos 5 espaços");

    if (falhas) { printf("test_estados: %d falha(s)\n", falhas); return 1; }
    printf("test_estados: ok\n");
    return 0;
}
