// O dono publica uma lista nova no desktop e o Bartop, sempre ligado, a mostra sozinho: reabre só quando a lista já
// foi baixada, ninguém mexe no controle há 1 minuto e não há download, jogo ou sincronização. Nunca reabre em círculo.
#define LUME_LINUX 1
#include <stdio.h>
#include "lume_core.h"
#include "lume_oficial.h"
int main(void) {
    printf("nova=%d igual=%d nada=%d mexendo=%d ocupado=%d desfeita=%d primeira=%d\n",
        lume_oficial_reabrir(7, 8, 60000, 0), lume_oficial_reabrir(8, 8, 900000, 0), lume_oficial_reabrir(8, 0, 900000, 0),
        lume_oficial_reabrir(7, 8, 59000, 0), lume_oficial_reabrir(7, 8, 900000, 1), lume_oficial_reabrir(8, 7, 60000, 0),
        lume_oficial_reabrir(0, 1, 60000, 0));
    return 0;
}
