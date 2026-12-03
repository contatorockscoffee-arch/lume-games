// Decodificador PNG do Lume (stb_image da toolchain OpenOrbis).
// O SDL2_image do OpenOrbis não lê PNG no PS4; por isso o app decodifica aqui.
// O mesmo arquivo é usado pela pré-visualização no PC (preview/), para testar o mesmo caminho.
// No PS4 a implementação do stb_image já vem de ../_common/png.cpp (compilado pelo build.bat);
// só a build WebAssembly da pré-visualização precisa gerá-la aqui.
#if defined(__wasm__)
#define STB_IMAGE_IMPLEMENTATION
#endif
#define STBI_ONLY_PNG
#define STBI_ONLY_JPEG
#define STBI_NO_STDIO
#define STBI_NO_HDR
#define STBI_NO_LINEAR
#define STBI_NO_SIMD
#define STBI_ASSERT(x) ((void)0)
#include <stb/stb_image.h>

#include "lume_png.h"

extern "C" uint8_t* lume_png_decode(const uint8_t* data, int len, int* w, int* h) {
    int comp = 0;
    return (uint8_t*)stbi_load_from_memory((const stbi_uc*)data, len, w, h, &comp, 4);
}

extern "C" const char* lume_png_error(void) { return stbi_failure_reason(); }

extern "C" void lume_png_free(uint8_t* p) { stbi_image_free(p); }
