// Ver lume_tv_app.h.
#include "lume_tv_app.h"
#include "lume_core.h"
#include <SDL2/SDL.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static const char* dir() { const char* d = getenv("LUME_TV_DIR"); return d && *d ? d : "/data/lume-tv"; }
static const char* proximo() { const char* p = getenv("LUME_TV_PROXIMO"); return p && *p ? p : "/run/lume-proximo"; }
static const char* prog() { const char* p = getenv("LUME_TV"); return p && *p ? p : "/usr/bin/lume-tv"; }

static volatile int instalando = 0, instalou = 0; static char resultado[200];
static int instala(void*) {
    char cmd[300]; snprintf(cmd, sizeof cmd, "%s navegador instalar 2>> %s/lume-tv.log", prog(), dir());
    FILE* f = popen(cmd, "r"); resultado[0] = 0; char l[200];
    if (f) { while (fgets(l, sizeof l, f)) snprintf(resultado, sizeof resultado, "%s", l); pclose(f); }
    size_t n = strlen(resultado); while (n && (resultado[n - 1] == '\n' || resultado[n - 1] == '\r')) resultado[--n] = 0;
    instalando = 0; instalou = 1; return 0;
}

const char* lume_tv_acao(int id) {
    static const char* const ARG[] = {"abrir netflix", "abrir disney", "abrir prime", "abrir max", "abrir youtube", "espelhar iphone", "espelhar android", "espelhar android-sem-fio"};
    static const char* const NOME[] = {"Abrindo a Netflix", "Abrindo o Disney+", "Abrindo o Prime Video", "Abrindo o Max", "Abrindo o YouTube", "Espelhar o iPhone", "Espelhar o Android", "Espelhar o Android sem fio"};
    if (id == 20) {   // baixar o navegador numa thread: o Lume continua usável
        if (instalando) return nullptr;
        instalando = 1; SDL_Thread* t = SDL_CreateThread(instala, "lume-tv-instala", nullptr);
        if (t) SDL_DetachThread(t); else { instalando = 0; lume_toast("Não deu para começar o download"); }
        return nullptr;
    }
    if (id < 0 || id > 7) return nullptr;
    FILE* f = fopen(proximo(), "w"); if (!f) { lume_toast("Não deu para abrir o Modo TV"); return nullptr; }
    fprintf(f, "%s\n", ARG[id]); fclose(f);
    printf("[tv] %s: o Lume fecha e volta quando terminar\n", ARG[id]);
    return NOME[id];
}

void lume_tv_passo(void) {
    if (instalou) {
        instalou = 0;
        if (!strncmp(resultado, "erro ", 5)) lume_toast(resultado + 5);
        else if (!strcmp(resultado, "ok")) lume_toast("Navegador instalado. Escolha um serviço na aba TV.");
        else lume_toast("O navegador não foi instalado. Tente de novo.");
    }
    static Uint32 ultimo = 0; Uint32 agora = SDL_GetTicks();
    if (!lume_tv_visivel() || agora - ultimo < 1000) return;
    ultimo = agora;
    char p[300]; struct stat st;
    snprintf(p, sizeof p, "%s/chrome/opt/google/chrome/chrome", dir());
    if (!instalando && stat(p, &st) == 0) {
        char v[40] = ""; snprintf(p, sizeof p, "%s/chrome/versao", dir());
        FILE* f = fopen(p, "r"); if (f) { if (fgets(v, sizeof v, f)) { char* e = strpbrk(v, "-\r\n"); if (e) *e = 0; } fclose(f); }
        lume_tv_navegador(2, 100, v); return;
    }
    snprintf(p, sizeof p, "%s/instalando", dir());
    if (instalando || stat(p, &st) == 0) {
        int pct = 0; snprintf(p, sizeof p, "%s/instalar.txt", dir());
        FILE* f = fopen(p, "r"); if (f) { if (fscanf(f, "%d", &pct) != 1) pct = 0; fclose(f); }
        lume_tv_navegador(1, pct < 0 ? 0 : pct > 100 ? 100 : pct, ""); return;
    }
    lume_tv_navegador(0, 0, "");
}
