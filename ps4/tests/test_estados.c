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
    lume_state_quando(l, sizeof l, 1, 5, 7, 2026, 9, 4);
    CONFERE(!strcmp(l, "05/07/2026 09:04"), "data e hora do espaço");
    lume_state_quando(l, sizeof l, 0, 0, 0, 0, 0, 0);
    CONFERE(!strcmp(l, "Vazio"), "espaço vazio");
    // prévia: fora da pasta dos estados, uma por espaço, e só para o estado com que foi gravada
    lume_previa_path(p, sizeof p, "/data/lume-retro/previas", "snes", base, 3);
    CONFERE(!strcmp(p, "/data/lume-retro/previas/snes/Jogo Teste (Brasil).3"), "arquivo da prévia");
    static uint8_t arq[sizeof(LumePrevia) + LUME_PREVIA_W * LUME_PREVIA_W * 4]; LumePrevia h, v; lume_previa_cab(&h, 4.f / 3, 1000, 77);
    CONFERE(h.w == 400 && h.h == 300, "prévia 4:3");
    static uint32_t jogo[256 * 224]; for (int i = 0; i < 256 * 224; i++) jogo[i] = 0x00204060u;
    size_t n = sizeof h + (size_t)h.w * h.h * 4; memcpy(arq, &h, sizeof h); lume_previa_reduz(jogo, 256, 224, (uint32_t*)(arq + sizeof h), h.w, h.h);
    uint32_t px; memcpy(&px, arq + n - 4, 4); CONFERE(px == 0xFF204060u, "cor da prévia");
    CONFERE(lume_previa_vale(arq, n, 1000, 77, &v) && v.w == 400, "prévia do próprio estado");
    CONFERE(!lume_previa_vale(arq, n, 1000, 78, &v), "estado trocado: a prévia antiga não aparece");
    CONFERE(!lume_previa_vale(arq, n - 4, 1000, 77, &v), "prévia cortada é recusada");
    lume_previa_cab(&h, 0.5f, 1, 1); CONFERE(h.h == 400 && h.w == 200, "jogo em pé");
    lume_previa_cab(&h, 0, 1, 1); CONFERE(h.w == 400 && h.h == 300, "sem proporção: 4:3");
    CONFERE(LUME_STATE_SLOTS >= 5, "pelo menos 5 espaços");

    if (falhas) { printf("test_estados: %d falha(s)\n", falhas); return 1; }
    printf("test_estados: ok\n");
    return 0;
}
