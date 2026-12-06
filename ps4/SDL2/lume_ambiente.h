// Chamada do emulador ao Lume (retro_environment) sem dados. Responde sem tocar no endereço 0:
//   1 = o recurso existe, 0 = pedido sem sentido sem dados, -1 = segue normalmente (tem dados, ou NULL é válido).
#pragma once
#include "libretro.h"
static inline int lume_ambiente_sem_dados(unsigned cmd, const void* data) {
    if (data) return -1;
    switch (cmd) {
        case RETRO_ENVIRONMENT_GET_AUDIO_VIDEO_ENABLE: case RETRO_ENVIRONMENT_GET_VARIABLE: case RETRO_ENVIRONMENT_SET_VARIABLES:
            return 1;
        case RETRO_ENVIRONMENT_GET_CAN_DUPE: case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
        case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY: case RETRO_ENVIRONMENT_GET_LOG_INTERFACE: case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE:
        case RETRO_ENVIRONMENT_GET_CORE_OPTIONS_VERSION: case RETRO_ENVIRONMENT_SET_GEOMETRY: case RETRO_ENVIRONMENT_SET_SYSTEM_AV_INFO:
        case RETRO_ENVIRONMENT_SET_ROTATION: case RETRO_ENVIRONMENT_GET_LANGUAGE: case RETRO_ENVIRONMENT_GET_PREFERRED_HW_RENDER:
        case RETRO_ENVIRONMENT_SET_HW_RENDER: case RETRO_ENVIRONMENT_GET_USERNAME: case RETRO_ENVIRONMENT_SET_DISK_CONTROL_INTERFACE:
            return 0;
        default: return -1;
    }
}
