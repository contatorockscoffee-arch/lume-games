// Fechar o Lume não pode rodar as limpezas do exit() (atexit): o OpenSSL se desmontava enquanto a sincronização
// ainda usava a rede e o Lume caía com "Segmentation fault". O que já foi escrito no log tem que sair.
#include "lume_linux_tela.h"
static void limpeza(void) { printf("limpeza do exit\n"); }
int main(void) {
    atexit(limpeza);
    SDL_Init(SDL_INIT_EVENTS);
    printf("fechando\n");
    lume_linux_sair();
    return 3;
}
