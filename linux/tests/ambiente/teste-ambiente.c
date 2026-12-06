// Um emulador pode chamar o Lume sem mandar dados (NULL), só para saber se o recurso existe. O Lume escrevia a resposta
// no endereço 0 e caía: foi o que derrubou Master System e Game Gear no Bartop.
#include <stdio.h>
#include <stddef.h>
#include "libretro.h"
#include "lume_ambiente.h"
int main(void) {
    int x = 0;
    printf("existe=%d%d%d nao=%d%d%d segue=%d%d%d comdados=%d\n",
        lume_ambiente_sem_dados(RETRO_ENVIRONMENT_GET_AUDIO_VIDEO_ENABLE, NULL), lume_ambiente_sem_dados(RETRO_ENVIRONMENT_GET_VARIABLE, NULL), lume_ambiente_sem_dados(RETRO_ENVIRONMENT_SET_VARIABLES, NULL),
        lume_ambiente_sem_dados(RETRO_ENVIRONMENT_SET_PIXEL_FORMAT, NULL), lume_ambiente_sem_dados(RETRO_ENVIRONMENT_SET_GEOMETRY, NULL), lume_ambiente_sem_dados(RETRO_ENVIRONMENT_SET_DISK_CONTROL_INTERFACE, NULL),
        lume_ambiente_sem_dados(RETRO_ENVIRONMENT_GET_INPUT_BITMASKS, NULL), lume_ambiente_sem_dados(RETRO_ENVIRONMENT_SHUTDOWN, NULL), lume_ambiente_sem_dados(RETRO_ENVIRONMENT_SET_AUDIO_BUFFER_STATUS_CALLBACK, NULL),
        lume_ambiente_sem_dados(RETRO_ENVIRONMENT_GET_VARIABLE, &x));
    return 0;
}
