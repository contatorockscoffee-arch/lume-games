// lume-botao: texto -> botões do controle 1 (lume_linux_remoto.h). Palavra desconhecida não aperta nada.
#include "lume_linux_remoto.h"
int main(void) {
    printf("%d %d %d %d %d\n",
        lume_linux_botoes_txt("cruz") == ORBIS_PAD_BUTTON_CROSS,
        lume_linux_botoes_txt("baixo direita\n") == (ORBIS_PAD_BUTTON_DOWN | ORBIS_PAD_BUTTON_RIGHT),
        lume_linux_botoes_txt("options,l1") == (ORBIS_PAD_BUTTON_OPTIONS | ORBIS_PAD_BUTTON_L1),
        lume_linux_botoes_txt("pular cruzada") == 0,
        lume_linux_botoes_txt("") == 0);
    return 0;
}
