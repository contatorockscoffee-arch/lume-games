// Acesso remoto: o lume_remoto.cpp de verdade com tela, som e TV inventados. Conversa com interop.js, que usa o bartop.js do desktop.
// Pela entrada: "sim"/"nao" (a pessoa na TV), "desliga"/"liga" (Configurações). Pela saída: o que a TV mostraria.
#include "lume_remoto.h"
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
int main(int, char** a) {
    setvbuf(stdout, nullptr, _IOLBF, 0);
    lume_remoto_iniciar(a[1], "9.9.9", atoi(a[2])); lume_remoto_ligar(1);
    static uint32_t jogo[320 * 240]; int16_t som[512]; for (int i = 0; i < 512; i++) som[i] = (int16_t)(i * 10);
    for (int i = 0; i < 320 * 240; i++) jogo[i] = i % 320 < 160 ? 0xFF0000 : 0x0000FF;   // metade vermelha, metade azul
    char nome[64], cod[8], ult[8] = "", t[128]; uint32_t antes = 0; int pediu = 0;
    for (;;) {
        struct pollfd p = {0, POLLIN, 0};
        if (poll(&p, 1, 5) > 0) {
            if (!fgets(t, sizeof t, stdin)) return 0;
            if (!strncmp(t, "sim", 3)) lume_remoto_responder(1); else if (!strncmp(t, "nao", 3)) lume_remoto_responder(0);
            else lume_remoto_ligar(!strncmp(t, "liga", 4));
        }
        if (lume_remoto_pedido(nome, sizeof nome, cod)) { if (strcmp(ult, cod)) { strcpy(ult, cod); printf("TV %s %s\n", cod, nome); } } else ult[0] = 0;
        if (lume_remoto_aviso(t, sizeof t)) printf("AVISO %s\n", t);
        if (lume_remoto_pede_quadro() && !pediu) { pediu = 1; printf("PEDIU QUADRO\n"); }
        if (!lume_remoto_ativo()) pediu = 0;
        lume_remoto_quadro(jogo, 320, 240, 320 * 4, 1360, 768, 168, 0, 1024, 768, 0); lume_remoto_som(som, 256, 48000);
        uint8_t d[4]; uint32_t b = lume_remoto_controle(d); if (b != antes) { antes = b; printf("CONTROLE %x %d %d %d %d\n", b, d[0], d[1], d[2], d[3]); }
    }
}
