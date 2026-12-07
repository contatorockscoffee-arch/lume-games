// lume-botao: texto -> botões do controle 1 (lume_linux_remoto.h). Palavra desconhecida não aperta nada.
#define LUME_BOTAO_ARQ "botao-teste"
#include "lume_linux_remoto.h"
int main(void) {
    // jogador 3 simulado, apertando "bola"; o 2 não existe; o 1 é o controle de sempre, nunca simulado
    FILE* f = fopen("botao-teste-3", "w"); if (!f) return 1; fputs("bola", f); fclose(f);
    printf("%d%d%d %d ", lume_linux_controle_simulado(1), lume_linux_controle_simulado(2), lume_linux_controle_simulado(3),
        lume_linux_botoes_remotos(3) == ORBIS_PAD_BUTTON_CIRCLE && !lume_linux_botoes_remotos(2) && !lume_linux_botoes_remotos(1));
    remove("botao-teste-3");
    printf("%d %d %d %d %d\n",
        lume_linux_botoes_txt("cruz") == ORBIS_PAD_BUTTON_CROSS,
        lume_linux_botoes_txt("baixo direita\n") == (ORBIS_PAD_BUTTON_DOWN | ORBIS_PAD_BUTTON_RIGHT),
        lume_linux_botoes_txt("options,l1") == (ORBIS_PAD_BUTTON_OPTIONS | ORBIS_PAD_BUTTON_L1),
        lume_linux_botoes_txt("pular cruzada") == 0,
        lume_linux_botoes_txt("") == 0);
    return 0;
}
