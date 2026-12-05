// Lume no Linux: implementação do stb_image (no PS4 ela vem de ps4/_common/png.cpp, que depende do
// sistema do PS4). Inclui o zlib do stb, que lume_retro.cpp usa (stbi_zlib_decode_noheader_malloc).
#define STBI_ASSERT(x)
#define STB_IMAGE_IMPLEMENTATION
#include <stb/stb_image.h>
