// Lista nova no disco: entra na tela sem reabrir o app, quando ninguém está mexendo no controle e nada está em andamento.
#include <stdio.h>
#include "lume_lista.h"
int main(void) {
    printf("abrindo=%d mexendo=%d nada=%d ocupado=%d menu=%d navegando=%d",
        lume_lista_trocar_agora(1, 1, 2000, 5000), lume_lista_trocar_agora(1, 1, 500, 5000), lume_lista_trocar_agora(0, 1, 900000, 900000),
        lume_lista_trocar_agora(1, 0, 900000, 900000), lume_lista_trocar_agora(1, 1, 10000, 900000), lume_lista_trocar_agora(1, 1, 3000, 900000));
    return 0;
}
