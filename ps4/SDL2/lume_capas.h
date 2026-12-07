// Pacote de capas embutido (2.4.1) — leitura do capas.pak. Sem SDL e sem libc: compila para o PS4 e para a
// pré-visualização em WebAssembly (os testes rodam com chaves e capas inventadas).
//
// Formato "LCP1" (little-endian), gerado pelo modo dono do Lume desktop (exportador --alvo ps4):
//   cabeçalho de 16 bytes: "LCP1", u32 contagem, u32 0, u32 0
//   contagem x 16 bytes, em ordem crescente de keyHash: u64 keyHash, u32 offset (desde o início), u32 tamanho
//   blobs: JPEG baseline 120x160 (chaves iguais podem apontar para o mesmo blob)
// keyHash = FNV-1a de 64 bits da chave em UTF-8. Chaves:
//   rom/<pasta do console>/<nome normalizado>   (lume_capas_norm)
//   ps4/<TITLE_ID em maiúsculas>
//   serial/<SERIAL em maiúsculas>
//   hb/<slug>
//   url/<hash do endereço da capa no catálogo>   (lume_capas_hash_url)
#pragma once
#include <stdint.h>
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
uint64_t lume_capas_hash(const char* key);
// Capa pelo endereço que está no catálogo: hash da chave url/<FNV-1a 64 do endereço, 16 hex> (K.url no desktop). A capa enviada
// ao servidor vale de /catalog/capa/ em diante, para não depender do endereço do servidor. 0 = sem endereço.
uint64_t lume_capas_hash_url(const char* url);
// Nome normalizado (igual ao loose() de tools/buscar-capas.mjs): sem (tags) nem [tags], sem acento, minúsculas,
// "&" vira "and", a palavra "the" some, algarismos romanos ii..x viram 2..10, e só sobram a-z e 0-9.
// Devolve o tamanho escrito (0 se não sobrar nada).
int lume_capas_norm(const char* title, char* out, int cap);
// Monta a chave: kind = "rom", "ps4", "serial" ou "hb"; console só vale para "rom" (pasta do console).
int lume_capas_make_key(const char* kind, const char* console, const char* name, char* out, int cap);
// Procura keyHash na tabela de entradas (count x 16 bytes, como no arquivo). 1 = achou.
int lume_capas_find(const uint8_t* entries, uint32_t count, uint64_t keyHash, uint32_t* offset, uint32_t* size);
// Confere o cabeçalho (16 bytes). Devolve a contagem ou -1 se não for um capas.pak válido.
int lume_capas_header(const uint8_t* head16);
#ifdef __cplusplus
}
#endif
