// Botões de console da Loja de ROMs na ordem do desktop: mais jogos primeiro, empate pelo nome,
// console vazio ou sem emulador fica de fora. Dados inventados.
#include <stdio.h>
#include "lume_ordem_consoles.h"
int main(void) {
    const char* nome[] = {"NES", "SNES", "Mega Drive", "Game Boy", "Saturn", "atari 2600", "PlayStation"};
    int total[]        = {   40,    120,           40,          0,       90,           40,           500};
    int tem[]          = {    1,      1,            1,          1,        1,            1,             0};
    int out[8]; int n = lume_ordem_consoles(total, nome, tem, 7, out);
    for (int i = 0; i < n; i++) printf("%s%s %d", i ? ", " : "", nome[out[i]], total[out[i]]);
    printf("\n");
    return 0;
}
