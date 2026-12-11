// Extração de .zip da fila de ROMs (miniz, vendor/miniz). Extrai um arquivo por vez, em blocos, sem pôr
// o .zip inteiro na memória (discos de PS1 têm centenas de MB).
#pragma once
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif

// Extrai todo o zipPath para destDir (cria as pastas). accepts(nome, user) diz se o emulador abre o arquivo;
// mainOut recebe o caminho completo do arquivo principal (prioridade: .m3u, .cue, .ccd/.toc, outro aceito).
// cancel: se ficar != 0, para. Devolve o número de arquivos extraídos, ou -1 (why diz o motivo).
int lume_unzip_all(const char* zipPath, const char* destDir, int (*accepts)(const char* name, void* user), void* user,
                   char* mainOut, int mainLen, char* why, int whyLen, volatile int* cancel);

// Um arquivo do zip comprimido com deflate (método 8), inteiro na memória: devolve o conteúdo (malloc) com
// exatamente `esperado` bytes, ou NULL. É o que o emulador usa para abrir a ROM de dentro de um .zip.
void* lume_inflate_cru(const void* src, size_t n, size_t esperado, size_t* outLen);

#ifdef __cplusplus
}
#endif
