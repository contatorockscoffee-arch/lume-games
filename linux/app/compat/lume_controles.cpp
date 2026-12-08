// Ver lume_controles.h.
#include "lume_controles.h"
#include "lume_core.h"
#include <SDL2/SDL.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <string>

static const char* prog() { const char* p = getenv("LUME_CONTROLES"); return p ? p : "/usr/bin/lume-parear-controle"; }
static SDL_mutex* mtx = nullptr; static SDL_cond* cond = nullptr;
static int pedido = -1; static std::string pId;                // da interface para a thread
static bool temLista = false, pronto = false, aberta = false;  // da thread para a interface (aberta: o contrário)
static std::string lista, aviso, recado; static int codigo = 0;
static Uint32 ultimoPasso = 0;                                  // o laço do menu não roda durante o jogo

static int roda(const std::string& arg, std::string* sai) {
    FILE* f = popen((std::string(prog()) + " " + arg + " 2>/dev/null").c_str(), "r"); if (!f) return 1;
    char b[512]; while (fgets(b, sizeof b, f)) if (sai) *sai += b;
    int r = pclose(f); return WIFEXITED(r) ? WEXITSTATUS(r) : 1;
}
static void leLista() {
    std::string l; int r = roda("lista", &l);
    SDL_LockMutex(mtx); lista = l; codigo = r; temLista = true; SDL_UnlockMutex(mtx);
}
static int trabalha(void*) {
    leLista();
    for (;;) {
        SDL_LockMutex(mtx);
        if (pedido < 0) SDL_CondWaitTimeout(cond, mtx, aberta ? 3000 : 30000);   // janela aberta: mostra quem liga e desliga
        int p = pedido; std::string id = pId; pedido = -1;
        bool noMenu = SDL_GetTicks() - ultimoPasso < 3000;
        SDL_UnlockMutex(mtx);
        if (p < 0) { if (noMenu) leLista(); continue; }
        std::string a, rec;
        if (p == 0) {
            leLista();
            int r = roda("procurar 40", nullptr);
            printf("[controles] parear: %d\n", r);
            a = r == 0 ? "Controle conectado. Cruz procura outro." : r == 2 ? "Controle pareado. Aperte o botão PS dele para conectar."
              : r == 3 ? "Bluetooth não encontrado neste Bartop." : "Nenhum controle novo. Confira se a luz está piscando rápido e aperte Cruz.";
            if (r == 0) rec = "Controle sem fio conectado";
        } else if (id.size() == 17 && id.find_first_not_of("0123456789ABCDEF:") == std::string::npos) {   // entra numa linha de comando
            roda("esquecer " + id, nullptr); a = "Controle esquecido. Para usar de novo, pareie outra vez.";
        }
        leLista();
        SDL_LockMutex(mtx); aviso = a; recado = rec; pronto = true; SDL_UnlockMutex(mtx);
    }
    return 0;
}
void lume_controles_iniciar(void) {
    if (mtx) return;
    mtx = SDL_CreateMutex(); cond = SDL_CreateCond();
    SDL_Thread* t = SDL_CreateThread(trabalha, "lume-controles", nullptr); if (t) SDL_DetachThread(t);
}
void lume_controles_acao(int acao) {
    if (!mtx || acao < 0 || acao > 1) return;
    SDL_LockMutex(mtx); pedido = acao; pId = lume_controles_ui_id(); SDL_CondSignal(cond); SDL_UnlockMutex(mtx);
}
void lume_controles_passo(void) {
    if (!mtx) return;
    SDL_LockMutex(mtx); ultimoPasso = SDL_GetTicks();
    if (aberta != (lume_controles_ui_aberta() != 0)) { aberta = !aberta; SDL_CondSignal(cond); }
    if (temLista) {
        temLista = false; lume_controles_ui_comeco();
        for (size_t i = 0; i < lista.size();) {
            size_t f = lista.find('\n', i); if (f == std::string::npos) f = lista.size();
            std::string l = lista.substr(i, f - i); i = f + 1;
            size_t a = l.find('\t'), b = a == std::string::npos ? a : l.find('\t', a + 1), c = b == std::string::npos ? b : l.find('\t', b + 1);
            if (c != std::string::npos) lume_controles_ui_um(l.substr(0, a).c_str(), l.substr(c + 1).c_str(), atoi(l.c_str() + a + 1), atoi(l.c_str() + b + 1));
        }
        lume_controles_ui_fim(codigo != 3);
    }
    if (pronto && pedido < 0) {
        pronto = false; lume_controles_ui_pronto(aviso.c_str());
        if (!recado.empty()) { lume_toast(recado.c_str()); recado.clear(); }
    }
    SDL_UnlockMutex(mtx);
}
