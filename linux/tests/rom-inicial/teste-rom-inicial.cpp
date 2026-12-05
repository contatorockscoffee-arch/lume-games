// Loja de ROMs do Bartop ao abrir: as contagens dos consoles chegam com a aba ROMs já na tela, e o primeiro
// botão (o console com mais jogos) fica marcado. O núcleo tem que pedir os jogos dele ao app
// (LUME_ACT_CONSOLE_OPEN); antes, o botão ficava marcado com "Nada encontrado" até a pessoa trocar de console.
// Consoles e quantidades inventados.
#include <stdio.h>
#include <stdlib.h>
#include "lume_core.h"
void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }
int main(void) {
    lume_init(1920, 1080);
    lume_register_system(0, "Console Teste A", "CONSOLE TESTE A", "TSTA", 0x3366ff, "Core Teste A", "testa");
    lume_register_system(1, "Console Teste B", "CONSOLE TESTE B", "TSTB", 0xff6633, "Core Teste B", "testb");
    lume_set_system_count(0, 1);
    lume_set_system_count(1, 2);   // B tem mais jogos: é o primeiro botão
    // como o app (main.cpp): atende cada pedido e avisa que o console carregou, até não haver pedido novo
    int jogo = -1, a, aberto = -1;
    for (int volta = 0; volta < 5; volta++) {
        int pedido = -1;
        while ((a = lume_take_action(&jogo)) != 0) if (a == LUME_ACT_CONSOLE_OPEN) pedido = jogo;
        if (pedido < 0) break;
        aberto = pedido; lume_console_loaded(aberto);
    }
    printf("aberto=%d\n", aberto);
    return 0;
}
