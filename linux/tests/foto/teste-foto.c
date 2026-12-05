// "lume-botao foto" cria /tmp/lume-foto e espera /tmp/lume-tela.bmp. O Lume só desenha quando algo muda:
// com a tela parada a foto nunca saía ("o Lume não respondeu"). lume_linux_foto_pedida() faz o laço
// principal desenhar de novo quando há pedido. Imagem inventada (superfície 64x36 cinza).
#include "lume_linux_tela.h"
int main(void) {
    SDL_Init(0); (void)SDL_GetTicks();   // o relógio do SDL começa aqui (no Lume, começa ao abrir)
    unlink("/tmp/lume-foto"); unlink("/tmp/lume-tela.bmp");
    printf("sem pedido=%d\n", lume_linux_foto_pedida());
    FILE* f = fopen("/tmp/lume-foto", "w"); if (f) fclose(f);
    printf("com pedido=%d\n", lume_linux_foto_pedida());
    SDL_Surface* s = SDL_CreateRGBSurfaceWithFormat(0, 64, 36, 32, SDL_PIXELFORMAT_ARGB8888);
    SDL_FillRect(s, NULL, 0xFF808080);
    SDL_Delay(300);       // lume_linux_foto olha o pedido no máximo a cada 250 ms (o Lume já está aberto há tempo)
    lume_linux_foto(s);   // o desenho que o pedido provoca grava a foto
    printf("foto=%d depois=%d\n", access("/tmp/lume-tela.bmp", F_OK) == 0, lume_linux_foto_pedida());
    SDL_FreeSurface(s); unlink("/tmp/lume-tela.bmp");
    return 0;
}
