// "killall lume" (S95lume stop, lume-atualizar-sistema, medição) manda SIGTERM. O SDL transforma o sinal
// num evento SDL_QUIT e o Lume tem que fechar ao ver esse evento; antes ele seguia aberto e o S95lume
// abria um segundo Lume, os dois brigando pela tela. Sem tela: SDL só com eventos.
#include <signal.h>
#include "lume_linux_tela.h"
int main(void) {
    if (SDL_Init(SDL_INIT_EVENTS) != 0) { printf("SDL_Init falhou: %s\n", SDL_GetError()); return 1; }
    SDL_Event e; int fechar = 0;
    while (SDL_PollEvent(&e)) fechar |= lume_linux_pedido_fechar(&e);   // nada de pedido antes do sinal
    printf("antes=%d\n", fechar);
    raise(SIGTERM);
    SDL_PumpEvents();
    printf("emulador=%d\n", lume_linux_fechar_pendente());           // no emulador: sem tirar o evento da fila
    while (SDL_PollEvent(&e)) fechar |= lume_linux_pedido_fechar(&e);
    printf("depois=%d\n", fechar);
    SDL_Quit();
    return 0;
}
