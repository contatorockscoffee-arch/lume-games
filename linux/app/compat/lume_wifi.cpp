// Ver lume_wifi.h. A senha vai pela entrada do programa (não aparece na lista de processos nem no log).
#include "lume_wifi.h"
#include "lume_core.h"
#include <SDL2/SDL.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <string>

static const char* prog() { const char* p = getenv("LUME_WIFI"); return p ? p : "/usr/bin/lume-wifi"; }
static SDL_mutex* mtx = nullptr; static SDL_cond* cond = nullptr;
static int pedido = -1; static std::string pId, pNome, pSenha;               // da interface para a thread
static bool temLista = false, temLinha = false;                              // da thread para a interface
static std::string lista, aviso, linha, recado;
static Uint32 ultimoPasso = 0;                                                // o laço do menu não roda durante o jogo

static std::string roda(const char* arg) {
    std::string cmd = std::string(prog()) + " " + arg + " 2>/dev/null", r; char b[512];
    FILE* f = popen(cmd.c_str(), "r"); if (!f) return r;
    while (fgets(b, sizeof b, f)) r += b;
    pclose(f); return r;
}
static int conecta(const std::string& id, const std::string& senha) {
    // o id vem do próprio lume-wifi; confere mesmo assim, porque entra numa linha de comando
    if (id.empty() || id.find_first_not_of("0123456789abcdefghijklmnopqrstuvwxyz_") != std::string::npos) return 3;
    FILE* f = popen((std::string(prog()) + " conectar " + id + " >/dev/null 2>&1").c_str(), "w"); if (!f) return 1;
    fprintf(f, "%s\n", senha.c_str());
    int r = pclose(f); return WIFEXITED(r) ? WEXITSTATUS(r) : 1;
}
static void atualizaLinha() {
    std::string e = roda("estado"); while (!e.empty() && e.back() == '\n') e.pop_back();
    SDL_LockMutex(mtx);
    linha = e.rfind("ligada ", 0) == 0 ? e.substr(7) : e == "sem-placa" ? "Sem placa Wi-Fi" : "Escolher rede"; temLinha = true;
    SDL_UnlockMutex(mtx);
}
static int trabalha(void*) {
    atualizaLinha();
    for (;;) {
        SDL_LockMutex(mtx);
        if (pedido < 0) SDL_CondWaitTimeout(cond, mtx, 30000);
        int p = pedido; std::string id = pId, nome = pNome, senha = pSenha; pedido = -1; pSenha.clear();
        bool noMenu = SDL_GetTicks() - ultimoPasso < 3000;
        SDL_UnlockMutex(mtx);
        if (p < 0) { if (noMenu) atualizaLinha(); continue; }   // no jogo, não gasta processador com isto
        std::string a, rec;
        if (p == 1) {
            int r = conecta(id, senha);
            printf("[wifi] conectar: %d\n", r);
            if (r == 0) { a = "Conectado em " + nome + "."; rec = "Wi-Fi conectado: " + nome; }
            else if (r == 2) a = "Não conectou em " + nome + ": confira a senha e tente de novo.";
            else if (r == 3) a = "A rede " + nome + " não está mais por perto.";
            else a = nome + " não respondeu. Chegue mais perto do roteador e tente de novo.";
        } else if (p == 2) {
            if (id.find_first_not_of("0123456789abcdefghijklmnopqrstuvwxyz_") == std::string::npos) roda(("esquecer " + id).c_str());
            a = "A senha de " + nome + " foi esquecida.";
        }
        std::string l = roda("lista");
        if (a.empty()) a = l.empty() ? "Nenhuma rede encontrada. Confira a antena e aperte Quadrado para procurar de novo." : "Cruz conecta na rede escolhida.";
        SDL_LockMutex(mtx); lista = l; aviso = a; recado = rec; temLista = true; SDL_UnlockMutex(mtx);
        atualizaLinha();
    }
    return 0;
}
void lume_wifi_iniciar(void) {
    if (mtx) return;
    mtx = SDL_CreateMutex(); cond = SDL_CreateCond();
    SDL_Thread* t = SDL_CreateThread(trabalha, "lume-wifi", nullptr); if (t) SDL_DetachThread(t);
}
void lume_wifi_acao(int acao) {
    if (!mtx || acao < 0 || acao > 2) return;
    SDL_LockMutex(mtx);
    pedido = acao; pId = lume_wifi_ui_id(); pNome = lume_wifi_ui_nome(); pSenha = acao == 1 ? lume_wifi_ui_senha() : "";
    SDL_CondSignal(cond); SDL_UnlockMutex(mtx);
}
void lume_wifi_passo(void) {
    if (!mtx) return;
    SDL_LockMutex(mtx); ultimoPasso = SDL_GetTicks();
    if (temLinha) { temLinha = false; lume_wifi_ui_linha(linha.c_str()); }
    if (temLista && pedido < 0) {
        temLista = false; lume_wifi_ui_comeco();
        for (size_t i = 0; i < lista.size();) {
            size_t f = lista.find('\n', i); if (f == std::string::npos) f = lista.size();
            std::string l = lista.substr(i, f - i); i = f + 1;
            size_t t[5], k = 0, de = 0; for (; k < 5; k++) { t[k] = l.find('\t', de); if (t[k] == std::string::npos) break; de = t[k] + 1; }
            if (k < 5) continue;
            lume_wifi_ui_rede(l.substr(0, t[0]).c_str(), l.substr(t[4] + 1).c_str(), atoi(l.c_str() + t[0] + 1), atoi(l.c_str() + t[1] + 1), atoi(l.c_str() + t[2] + 1), atoi(l.c_str() + t[3] + 1));
        }
        lume_wifi_ui_pronto(aviso.c_str());
        if (!recado.empty()) { lume_toast(recado.c_str()); recado.clear(); }
    }
    SDL_UnlockMutex(mtx);
}
