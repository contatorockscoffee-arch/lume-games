// Uma abertura do app, só a parte das capas, com as funções do próprio main.cpp (recortadas por test_capas_abertura.sh). Dados inventados.
// Uso: teste pacote | teste LISTA.json   (mostra o que foi pedido à internet)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <stdint.h>
#include <string>
#include <sys/stat.h>
#include <SDL2/SDL.h>
#include "lume_core.h"
#include "lume_capas.h"
#include "lume_nome_jogo.h"   // 2.6.3: capasKeys lê o código do nome do arquivo
#include "lume_capas_rede.h"
#define DATA_DIR "."
#define COVER_DIR "./covers"
#define ASSETS "./"
#define CATALOGO_OFICIAL_MARCA "./m"
void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }
struct Feed { const char* name; const char* url; int kind; }; static const Feed FEEDS[] = {{"", "", 0}}; static const int NFEEDS = 1;
struct DecReq; struct DecRes;
static std::string pedidos;
static bool fileExists(const char* p) { struct stat s; return stat(p, &s) == 0; }
static char* readFile(const char*, int*) { return nullptr; }
static bool writeFileAtomic(const char* p, const void* d, int n) { FILE* f = fopen(p, "wb"); if (!f) return false; fwrite(d, 1, (size_t)n, f); return fclose(f) == 0; }
static bool httpInit() { return true; }
static int romListUrls(char (*)[600], int) { return 0; }
static void romListCache(const char*, char*, int) {}
static char* fetchText(const char*, int*, char*, int) { return nullptr; }
static const char PNG[] = "\x89PNG\r\n\x1a\nimagem inventada";
static uint8_t* httpGet(const char* url, int* len, int, int* codigo = nullptr, int* espera = nullptr) {
    pedidos += std::string(pedidos.empty() ? "" : " ") + (strrchr(url, '/') + 1); int c = strstr(url, "404") ? 404 : strstr(url, "503") ? 503 : 200;
    if (codigo) *codigo = c;
    if (espera) *espera = c == 503 ? 3600 : 0;
    if (c != 200) return nullptr;
    *len = sizeof PNG; return (uint8_t*)memcpy(malloc(sizeof PNG), PNG, sizeof PNG);
}
struct MemBuf { char* b; int n, max; bool tooBig; };
static int memData(void* u, const unsigned char* d, size_t n) { MemBuf* m = (MemBuf*)u; m->b = (char*)realloc(m->b, (size_t)m->n + n); memcpy(m->b + m->n, d, n); m->n += (int)n; return 0; }
int lume_cloud_baixar(const char* c, int, const char*, int (*r)(void*, const unsigned char*, size_t), void* u, char*, int) { pedidos += std::string(pedidos.empty() ? "" : " ") + (strrchr(c, '/') + 1); r(u, (const unsigned char*)PNG, sizeof PNG); return 200; }
static int lume_oficial_decide(int, int) { return 0; }   // versão antiga
static bool oficialBaixar(int, bool) { return false; }
static int oficialGuardada() { return 0; }
#define CATALOGO_OFICIAL_URL ""
static int lume_oficial_versao(const char*, int) { return 0; }
#include "recorte.h"
static void u32(std::string& s, uint32_t v) { for (int i = 0; i < 4; i++) s += (char)(v >> (8 * i)); }
int main(int, char** a) {
    mkdir("covers", 0777); mkdir("misc", 0777); mtx = SDL_CreateMutex();
    if (!strcmp(a[1], "pacote")) {   // um pacote com a capa de CUSA90001 e de CUSA90005
        uint64_t h[2]; const char* id[2] = {"CUSA90001", "CUSA90005"}; char k[256]; for (int i = 0; i < 2; i++) { lume_capas_make_key("ps4", "", id[i], k, sizeof k); h[i] = lume_capas_hash(k); }
        if (h[0] > h[1]) { uint64_t t = h[0]; h[0] = h[1]; h[1] = t; }
        std::string p = "LCP1"; u32(p, 2); u32(p, 0); u32(p, 0); for (int i = 0; i < 2; i++) { u32(p, (uint32_t)h[i]); u32(p, (uint32_t)(h[i] >> 32)); u32(p, 48); u32(p, 20); } p += std::string(20, 'x');
        return !writeFileAtomic("misc/capas.pak", p.data(), (int)p.size());
    }
    lume_init(1280, 720); loadCapasIndex();
    FILE* f = fopen(a[1], "rb"); static char j[20000]; int n = (int)fread(j, 1, sizeof j, f); fclose(f);
    lume_begin_catalog(); lume_add_feed(j, n, LUME_FEED_GAMES); lume_end_catalog();
    queueAllMissingCoverJobs(); coversOnly = 1; workerMain(nullptr);
    fprintf(stderr, "%s\n", pedidos.empty() ? "nada" : pedidos.c_str());
}
