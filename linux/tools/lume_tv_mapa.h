// Modo TV do Bartop: o que cada botão do controle vira no navegador e no espelhamento (lume-tv-controle.c).
// Sem SDL e sem uinput: o teste linux/tests/tv/teste-mapa.c usa este arquivo direto.
//
// Modo "mouse" (Netflix, Disney+, Prime Video, Max): analógico esquerdo = ponteiro (R2 apertado = mais rápido),
//   analógico direito = rolar, X = clique, Bola = Esc, Quadrado = espaço (pausa), Triângulo = F (tela cheia),
//   direcional = setas, Start = Enter, L1/R1 = voltar/avançar página, L3 = clique direito.
// Modo "tv" (YouTube para TV): direcional ou analógico = setas, X = Enter, Bola = Esc (voltar), Quadrado = espaço.
// Em todos: PS (ou Select + Start juntos) fecha e volta ao Lume.
#pragma once
#include <stdint.h>
#include <string.h>

enum { TVB_A, TVB_B, TVB_X, TVB_Y, TVB_BACK, TVB_GUIDE, TVB_START, TVB_L3, TVB_R3, TVB_L1, TVB_R1, TVB_CIMA, TVB_BAIXO, TVB_ESQ, TVB_DIR, TVB_N };
enum { TV_SAIR, TV_MOUSE, TV_TECLAS };

// teclas que o programa entrega (o lume-tv-controle troca pelo código do Linux)
enum { TK_NADA, TK_CLIQUE, TK_CLIQUE_DIR, TK_ESC, TK_ENTER, TK_ESPACO, TK_F, TK_CIMA, TK_BAIXO, TK_ESQ, TK_DIR, TK_VOLTAR, TK_AVANCAR, TK_N };

typedef struct TvEstado {
    uint32_t bot;          // bits TVB_*
    int lx, ly, rx, ry;    // analógicos, -32768..32767
    int r2;                // gatilho direito, 0..32767
} TvEstado;
typedef struct TvSaida {
    int dx, dy, roda;              // movimento do ponteiro e da roda neste quadro
    int muda[TK_N];                // 1 apertou, -1 soltou, 0 nada
    int sair;                      // PS ou Select + Start
} TvSaida;
typedef struct TvMapa { int modo; uint32_t teclas; float sobraX, sobraY, sobraRoda; } TvMapa;

static inline int tv_tecla_do_botao(int modo, int b) {
    if (modo == TV_MOUSE) switch (b) {
        case TVB_A: return TK_CLIQUE; case TVB_L3: return TK_CLIQUE_DIR; case TVB_B: return TK_ESC; case TVB_X: return TK_ESPACO;
        case TVB_Y: return TK_F; case TVB_START: return TK_ENTER; case TVB_L1: return TK_VOLTAR; case TVB_R1: return TK_AVANCAR;
        case TVB_CIMA: return TK_CIMA; case TVB_BAIXO: return TK_BAIXO; case TVB_ESQ: return TK_ESQ; case TVB_DIR: return TK_DIR;
    }
    if (modo == TV_TECLAS) switch (b) {
        case TVB_A: case TVB_START: return TK_ENTER; case TVB_B: return TK_ESC; case TVB_X: return TK_ESPACO;
        case TVB_CIMA: return TK_CIMA; case TVB_BAIXO: return TK_BAIXO; case TVB_ESQ: return TK_ESQ; case TVB_DIR: return TK_DIR;
    }
    return TK_NADA;
}
static inline float tv_eixo(int v) {   // zona morta de 25% e curva: devagar perto do centro, rápido na borda
    float f = v / 32767.0f; if (f > 1) f = 1; if (f < -1) f = -1;
    float a = f < 0 ? -f : f; if (a < 0.25f) return 0;
    a = (a - 0.25f) / 0.75f; a = a * a; return f < 0 ? -a : a;
}
// Um passo (100 por segundo).
static inline void tv_passo(TvMapa* m, const TvEstado* e, TvSaida* s) {
    memset(s, 0, sizeof *s);
    uint32_t b = e->bot;
    s->sair = ((b >> TVB_GUIDE) & 1) || (((b >> TVB_BACK) & 1) && ((b >> TVB_START) & 1));
    if (m->modo == TV_SAIR) return;
    if (m->modo == TV_TECLAS) {   // analógico vale como direcional
        if (e->lx < -16000) b |= 1u << TVB_ESQ; if (e->lx > 16000) b |= 1u << TVB_DIR;
        if (e->ly < -16000) b |= 1u << TVB_CIMA; if (e->ly > 16000) b |= 1u << TVB_BAIXO;
    }
    if (((b >> TVB_BACK) & 1) && ((b >> TVB_START) & 1)) b &= ~((1u << TVB_BACK) | (1u << TVB_START));   // é a saída, não Enter
    uint32_t teclas = 0;
    for (int i = 0; i < TVB_N; i++) if ((b >> i) & 1) { int k = tv_tecla_do_botao(m->modo, i); if (k) teclas |= 1u << k; }
    for (int k = 1; k < TK_N; k++) { int antes = (m->teclas >> k) & 1, agora = (teclas >> k) & 1; if (antes != agora) s->muda[k] = agora ? 1 : -1; }
    m->teclas = teclas;
    if (m->modo == TV_MOUSE) {
        float vel = 14.0f * (e->r2 > 16000 ? 2.5f : 1.0f);
        m->sobraX += tv_eixo(e->lx) * vel; m->sobraY += tv_eixo(e->ly) * vel; m->sobraRoda += -tv_eixo(e->ry) * 0.35f;
        s->dx = (int)m->sobraX; s->dy = (int)m->sobraY; s->roda = (int)m->sobraRoda;
        m->sobraX -= s->dx; m->sobraY -= s->dy; m->sobraRoda -= s->roda;
    }
}
static inline int tv_modo(const char* nome) { return !strcmp(nome, "mouse") ? TV_MOUSE : !strcmp(nome, "tv") ? TV_TECLAS : TV_SAIR; }
