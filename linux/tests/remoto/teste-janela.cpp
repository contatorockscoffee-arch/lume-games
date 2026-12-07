// Janela "Autorizar este computador?": começa em Recusar (Cruz sem ler não autoriza), e o pedido que some fecha a janela.
#include "lume_core.h"
#include <stdio.h>
#include <stdlib.h>
void* lume_alloc(size_t n) { return malloc(n); }
void lume_free(void* p) { free(p); }
static void aperta(int b) { lume_button(b, 1); lume_button(b, 0); }
static int acao() { int g = -1, a = lume_take_action(&g); return a == LUME_ACT_CLOUD ? g : 0; }
int main() {
    lume_init(1920, 1080); lume_sync_state(0, 0, 0, 0, "");
    while (acao()) {}
    lume_remote_prompt("PC Inventado", "123456"); lume_render(); aperta(LB_CROSS); printf("%d ", acao());
    lume_remote_prompt("PC Inventado", "123457"); aperta(LB_LEFT); lume_remote_prompt("PC Inventado", "123457"); aperta(LB_CROSS); printf("%d ", acao());
    lume_remote_prompt("PC Inventado", "123458"); aperta(LB_LEFT); aperta(LB_CIRCLE); printf("%d ", acao());
    lume_remote_prompt("PC Inventado", "123459"); aperta(LB_LEFT); lume_remote_prompt(nullptr, ""); aperta(LB_CROSS); printf("%d ", acao());
    printf("%d\n", lume_setting("remoto"));
}
