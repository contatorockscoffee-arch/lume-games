// Um console de mentira, sem tela, com o código de verdade do app: conta (lume_cloud), HTTPS (lume_https), lista (lume_lista,
// lume_lista_app) e a Loja (lume_core). Recebe ordens pela entrada e responde uma linha JSON. Usado pelo teste
// de ponta a ponta (desktop/test/test-conta-ponta-a-ponta.js). Roda na pasta atual, que faz o papel de /data/lume-retro.
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <stdio.h>
#include <string.h>
#include <string>
#include <sys/socket.h>
#include <sys/time.h>
#include <SDL2/SDL.h>
#include <orbis/libkernel.h>
#include "lume_https.h"
#include "lume_cloud.h"
#include "lume_lista.h"
#include "lume_core.h"
#include "lume_capas.h"
#include "lume_capas_rede.h"

void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }

// ---- o que o main.cpp oferece ao lume_lista_app.h
#define ASSETS "assets/"
#define CATALOGO_OFICIAL_MARCA DATA_DIR "/oficial-estado.json"
#define LUME_CLEAN_BUILD 0
#define ROM_LISTS_DIR DATA_DIR "/listas-roms"
struct Feed { const char* name; const char* url; int kind; };
static const Feed FEEDS[] = {{"antiga.json", "", LUME_FEED_ROMS}}; static const int NFEEDS = 1;
static SDL_mutex *mtx, *dlMtx; static volatile int coverPaused = 0, emuActive = 0, listaPronta = 0, listaPedida = 0;
static int emuSys = -1, nJobs = 0, nReady = 0, coverJobsAdded = 0, wTotal = 0, wDone = 0, nDl = 0;
struct Dl { int game; bool removed, changed; }; static Dl dls[256];
static char* readFile(const char* p, int* len) { FILE* f = fopen(p, "rb"); if (!f) return nullptr; fseek(f, 0, SEEK_END); long n = ftell(f); rewind(f); char* b = (char*)malloc((size_t)n + 1); *len = (int)fread(b, 1, (size_t)n, f); b[*len] = 0; fclose(f); return b; }
static bool writeFileAtomic(const char* p, const void* d, int n) { FILE* f = fopen(p, "wb"); if (!f) return false; bool ok = fwrite(d, 1, (size_t)n, f) == (size_t)n; return fclose(f) == 0 && ok; }
static bool httpInit() { return true; }
static int loadRomLists(int* n) { *n = 0; return 0; }
static void jobHashClear() {} static void unloadConsoleRoms() {} static void decFlush(bool) {} static void decForgetFrom(int) {} static void queueAllMissingCoverJobs() {}
static int loadConsoleRoms(int, bool) { return 0; }
static void syncDownloadsToUi() { for (int i = 0; i < nDl; i++) if (dls[i].changed) { dls[i].changed = false; lume_dl_set(dls[i].game, LUME_DL_DOWNLOADING, .5f, 1, 1, 0, "baixando"); } }
#include "lume_lista_app.h"

// ---- rede: sockets comuns. "corta N" derruba a conexão depois de N bytes; "rede 0" = sem internet.
static long long cortaEm = -1; static bool semRede = false; static int pedidos = 0; static long long bytes = 0;
static int cConnect(void*, const char* host, int porta, char* why, int n) {
    pedidos++; if (semRede) { snprintf(why, (size_t)n, "sem rede"); return -1; }
    int s = socket(AF_INET, SOCK_STREAM, 0); sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons((uint16_t)porta); inet_pton(AF_INET, strcmp(host, "localhost") ? host : "127.0.0.1", &a.sin_addr);
    timeval tv{20, 0}; setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
    if (connect(s, (sockaddr*)&a, sizeof a)) { close(s); snprintf(why, (size_t)n, "conexão recusada"); return -1; }
    return s;
}
static int cRead(void*, int s, unsigned char* b, size_t n) {
    if (cortaEm == 0) return -1;
    if (cortaEm > 0 && (long long)n > cortaEm) n = (size_t)cortaEm;
    int r = (int)recv(s, b, n, 0); if (r > 0) { bytes += r; if (cortaEm > 0) cortaEm -= r; } return r;
}
static int cWrite(void*, int s, const unsigned char* b, size_t n) { return (int)send(s, b, n, MSG_NOSIGNAL); }
static void cClose(void*, int s) { close(s); }
static void cEntropy(void*, unsigned char* o, size_t n) { FILE* f = fopen("/dev/urandom", "rb"); if (f) { (void)!fread(o, 1, n, f); fclose(f); } }
static void cNow(void*, uint32_t* d, uint32_t* s) { time_t t = time(nullptr); *d = (uint32_t)(t / 86400 + 719528); *s = (uint32_t)(t % 86400); }

static std::string js(const char* s) { std::string o = "\""; for (; s && *s; s++) { if (*s == '"' || *s == '\\') o += '\\'; o += *s; } return o + "\""; }
static void estado(const char* feito, int r) {
    char c[160], l[600]; listaTexto(c, sizeof c, l, sizeof l);
    printf("@{\"feito\":\"%s\",\"r\":%d,\"fonte\":%d,\"itens\":%d,\"marca\":%s,\"conta\":%s,\"de\":%s,\"pronta\":%d,\"pedidos\":%d,\"bytes\":%lld,\"curto\":%s,\"texto\":%s,\"pulados\":[%d,%d,%d,%d]}\n", feito, r, listaFonte.tipo, listaItens,
        js(listaFonte.m.marca).c_str(), js(listaConta).c_str(), js(listaFonte.m.de).c_str(), listaPronta, pedidos, bytes, js(c).c_str(), js(l).c_str(), lume_feed_pulados(0), lume_feed_pulados(1), lume_feed_pulados(2), lume_feed_pulados(3));
    fflush(stdout);
}
static int recebeStr(void* u, const unsigned char* b, size_t n) { ((std::string*)u)->append((const char*)b, n); return 0; }
// snes existe; saturn é conhecido, mas este aparelho não tem o emulador
static int consoleDe(const char* c, const char*) { return !strcasecmp(c, "snes") || !strcasecmp(c, "super nintendo entertainment system") ? 0 : !strcasecmp(c, "saturn") ? -2 : -1; }

int main() {
    mtx = SDL_CreateMutex(); dlMtx = SDL_CreateMutex();
    LumeNet nb; memset(&nb, 0, sizeof nb); nb.connect = cConnect; nb.read = cRead; nb.write = cWrite; nb.close = cClose; nb.entropy = cEntropy; nb.now = cNow;
    lume_init(1280, 720); lume_register_system(0, "Super Nintendo", "SUPER NINTENDO", "SNES", 0x3366ff, "Core Teste", "snes"); lume_register_system(1, "Sega Saturn", "SATURN", "SAT", 0x3366ff, nullptr, "saturn");
    lume_set_rom_resolver(consoleDe);
    lume_cloud_setup(&nb, httpInit); listaIniciar();
    lume_begin_catalog(); listaCarregar(); if (listaFonte.m.rodada) lume_lista_limpar(listaFonte.pasta, listaFonte.m.rodada, listaFonte.m.rodada); lume_end_catalog();
    estado("aberto", 0);
    static char li[4000];
    while (fgets(li, sizeof li, stdin)) {
        li[strcspn(li, "\r\n")] = 0; char* a = strchr(li, ' '); if (a) *a++ = 0; else a = li + strlen(li);
        if (!strcmp(li, "sair")) break;
        else if (!strcmp(li, "busca")) { pedidos = 0; bytes = 0; bool ok = listaBuscar(*a == '1'); (void)ok; estado("busca", listaResultado); }
        else if (!strcmp(li, "troca")) { bool t = listaPronta; if (t) listaTrocar(); estado("troca", t); }
        else if (!strcmp(li, "avisa")) { if (avisoPendente) listaAvisar(); estado("avisa", !avisoPendente); }
        else if (!strcmp(li, "rede")) { semRede = *a == '0'; estado("rede", !semRede); }
        else if (!strcmp(li, "corta")) { cortaEm = atoll(a); estado("corta", 0); }
        else if (!strcmp(li, "sessao")) { FILE* f = fopen("nuvem.txt", "wb"); for (char* p = a; *p; p++) fputc(*p == '|' ? '\n' : *p, f); fputc('\n', f); fclose(f); lume_cloud_setup(&nb, httpInit); estado("sessao", lume_cloud_linked()); }
        else if (!strcmp(li, "baixa")) { int g = lume_find_game_by_url(a); if (g >= 0) { dls[nDl++] = {g, false, true}; syncDownloadsToUi(); } estado("baixa", g); }
        else if (!strcmp(li, "fila")) { printf("@{\"fila\":["); for (int i = 0; i < nDl; i++) printf("%s[%s,%s]", i ? "," : "", js(lume_game_title(dls[i].game)).c_str(), js(lume_game_pkg_url(dls[i].game)).c_str()); printf("]}\n"); fflush(stdout); }
        else if (!strcmp(li, "acha")) { int g = -1; for (int i = 0; i < lume_game_count(); i++) if (!strcmp(lume_game_title(i), a)) g = i; printf("@{\"i\":%d,\"url\":%s,\"capa\":%s,\"propria\":%d}\n", g, js(lume_game_pkg_url(g)).c_str(), js(lume_cover_url(g)).c_str(), lume_cover_own(g)); fflush(stdout); }
        else if (!strcmp(li, "capa")) { std::string s; int r = lume_cloud_baixar(a, 1, nullptr, recebeStr, &s, nullptr, 0); printf("@{\"r\":%d,\"bytes\":%zu}\n", r, s.size()); fflush(stdout); }
        else { printf("@{\"erro\":\"ordem\"}\n"); fflush(stdout); }
    }
}
