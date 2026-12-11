// Extração de .zip da fila de ROMs. O miniz entra aqui inteiro (um arquivo .c só) e só a leitura de zip é usada.
#define MINIZ_NO_TIME
#define MINIZ_NO_ZLIB_COMPATIBLE_NAMES
#define MINIZ_NO_ARCHIVE_WRITING_APIS
#include "../vendor/miniz/miniz.c"

#include "lume_unzip.h"
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <sys/stat.h>

static void unzipMkdirs(const char* path) {
    char t[700]; snprintf(t, sizeof t, "%s", path);
    for (char* p = t + 1; *p; p++) if (*p == '/') { *p = 0; mkdir(t, 0777); *p = '/'; }
    mkdir(t, 0777);
}
static const char* unzipExt(const char* n) { const char* d = strrchr(n, '.'); const char* s = strrchr(n, '/'); return (d && (!s || d > s)) ? d + 1 : ""; }
static int unzipRank(const char* n) { // menor = melhor arquivo principal
    const char* e = unzipExt(n);
    if (!strcasecmp(e, "m3u")) return 0; if (!strcasecmp(e, "cue")) return 1;
    if (!strcasecmp(e, "ccd") || !strcasecmp(e, "toc")) return 2; return 3;
}
// nome dentro do zip -> caminho relativo seguro ("" = recusar: absoluto, "..", vazio)
static int unzipSafe(const char* in, char* out, int n) {
    int k = 0;
    for (const char* p = in; *p && k < n - 1; p++) out[k++] = *p == '\\' ? '/' : *p;
    out[k] = 0;
    if (!k || out[0] == '/') return 0;
    for (char* seg = out; *seg;) {
        char* e = strchr(seg, '/'); int len = e ? (int)(e - seg) : (int)strlen(seg);
        if ((len == 2 && seg[0] == '.' && seg[1] == '.') || (len >= 2 && seg[len - 1] == ':')) return 0;
        if (!e) break; seg = e + 1;
    }
    for (int i = 0; out[i]; i++) { unsigned char c = (unsigned char)out[i]; if (c < 32 || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') out[i] = '_'; }
    return 1;
}

int lume_unzip_all(const char* zipPath, const char* destDir, int (*accepts)(const char*, void*), void* user,
                   char* mainOut, int mainLen, char* why, int whyLen, volatile int* cancel) {
    mz_zip_archive z; memset(&z, 0, sizeof z);
    if (mainOut && mainLen) mainOut[0] = 0; if (why && whyLen) why[0] = 0;
    if (!mz_zip_reader_init_file(&z, zipPath, 0)) {
        snprintf(why, whyLen, "Não deu para abrir o .zip (%s)", mz_zip_get_error_string(mz_zip_get_last_error(&z)));
        return -1;
    }
    unzipMkdirs(destDir);
    int n = (int)mz_zip_reader_get_num_files(&z), done = 0, best = 99;
    for (int i = 0; i < n; i++) {
        if (cancel && *cancel) { snprintf(why, whyLen, "Cancelado"); done = -1; break; }
        mz_zip_archive_file_stat st;
        if (!mz_zip_reader_file_stat(&z, (mz_uint)i, &st)) continue;
        if (st.m_is_directory) continue;
        if (!st.m_is_supported) { snprintf(why, whyLen, "O .zip usa compressão ou senha que o Lume não abre (%s)", st.m_filename); done = -1; break; }
        char rel[512]; if (!unzipSafe(st.m_filename, rel, sizeof rel)) continue; // nome perigoso: ignora
        char out[800]; snprintf(out, sizeof out, "%s/%s", destDir, rel);
        char* sl = strrchr(out, '/'); if (sl) { *sl = 0; unzipMkdirs(out); *sl = '/'; }
        char part[820]; snprintf(part, sizeof part, "%s.part", out);
        if (!mz_zip_reader_extract_to_file(&z, (mz_uint)i, part, 0)) {
            remove(part);
            snprintf(why, whyLen, "Erro ao extrair %s (%s; falta espaço?)", rel, mz_zip_get_error_string(mz_zip_get_last_error(&z)));
            done = -1; break;
        }
        remove(out);
        if (rename(part, out) != 0) { remove(part); snprintf(why, whyLen, "Não consegui renomear %s", rel); done = -1; break; }
        done++;
        if (mainOut && (!accepts || accepts(rel, user))) { int r = unzipRank(rel); if (r < best) { best = r; snprintf(mainOut, mainLen, "%s", out); } }
    }
    mz_zip_reader_end(&z);
    if (done == 0 && why && !why[0]) snprintf(why, whyLen, "O .zip está vazio");
    return done > 0 ? done : -1;
}

// O inflate do miniz (tinfl) lê o fluxo inteiro até o último bit. O do stb_image (versão do Ubuntu 24.04, com que o
// Lume do Bartop é montado) recusava um .zip perfeito quando o último código do fluxo ficava a menos de 16 bits do
// fim: "bad huffman code", e o jogo não abria.
void* lume_inflate_cru(const void* src, size_t n, size_t esperado, size_t* outLen) {
    size_t ol = 0; void* b = tinfl_decompress_mem_to_heap(src, n, &ol, 0);
    if (!b || ol != esperado) { mz_free(b); return NULL; }
    *outLen = ol; return b;
}
