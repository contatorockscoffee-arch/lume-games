#pragma once
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Decodifica PNG da memória para RGBA (R,G,B,A por pixel). Liberar com lume_png_free.
uint8_t*    lume_png_decode(const uint8_t* data, int len, int* w, int* h);
const char* lume_png_error(void);
void        lume_png_free(uint8_t* p);

#ifdef __cplusplus
}
#endif
