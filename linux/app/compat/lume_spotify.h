// Lume no Linux: Spotify completo num painel à direita, por cima do menu e do jogo (Bartop).
//
// O Spotify é o player web oficial (open.spotify.com) num Google Chrome SEM JANELA (lume_web.h): login, busca e
// listas no próprio Bartop, sem celular nem computador. Liga e desliga em Ajustes > Modo TV; desligado, nada roda.
// OPTIONS + SHARE juntos (Start + Select nos outros controles) abrem e escondem o painel em qualquer lugar: menu,
// Loja ou jogo. Escondido, a música continua; o painel só pede imagens ao Chrome enquanto está na tela.
// O jogo NÃO para: só o controle que abriu o painel deixa de ir para o jogo, até esconder o painel e soltar os botões.
//
// Com o painel aberto, esse controle vira mouse e teclado do Spotify:
//   analógico esquerdo (ou direcional): ponteiro    X: clicar    analógico direito: rolar    Bola: voltar
//   Triângulo: teclado    Quadrado: tocar/pausar    L1 / R1: música anterior / próxima
//   R3 (apertar o analógico direito): amplia para quase a tela toda e volta ao painel lateral
// No teclado: direcional escolhe a tecla, X escreve, Quadrado apaga, L1 (ou Triângulo) maiúsculas, R1 símbolos,
// OPTIONS confirma (Enter) e Bola fecha o teclado. Cada letra vai na hora para o campo que está marcado na página.
//
// A parte dos botões (LumeSpotCtl) não depende de SDL, de thread nem do Chrome: o teste linux/tests/spotify a usa direto.
#pragma once
#include <stdint.h>
#include <string.h>
#include "orbis/orbis_compat.h"

// OPTIONS + SHARE (no Linux o SHARE/Select chega como TOUCH_PAD: orbis_linux.cpp). Quase nenhum jogo usa os dois juntos.
#define LUME_SPOT_COMBO (ORBIS_PAD_BUTTON_OPTIONS | ORBIS_PAD_BUTTON_TOUCH_PAD)
#define LUME_SPOT_PORTAS 8
// Tamanho da página do Spotify (pixels da página) e da imagem no painel (80%: cabe 1080 de altura com folga).
enum { LUME_SPOT_PW = 900, LUME_SPOT_PH = 1180, LUME_SPOT_IW = 720, LUME_SPOT_IH = 944 };
// Ampliado (R3): página deitada, 16:9, mostrada a 85% (cabe também na tela 4:3, que tem 1440 de largura).
enum { LUME_SPOT_GPW = 1600, LUME_SPOT_GPH = 900, LUME_SPOT_GIW = 1360, LUME_SPOT_GIH = 765 };
static inline void lume_spot_pagina(int grande, int* w, int* h) { *w = grande ? LUME_SPOT_GPW : LUME_SPOT_PW; *h = grande ? LUME_SPOT_GPH : LUME_SPOT_PH; }
static inline void lume_spot_imagem_tam(int grande, int* w, int* h) { *w = grande ? LUME_SPOT_GIW : LUME_SPOT_IW; *h = grande ? LUME_SPOT_GIH : LUME_SPOT_IH; }

enum { SPOT_NADA, SPOT_ABRIU, SPOT_FECHOU, SPOT_CLIQUE_DESCE, SPOT_CLIQUE_SOBE, SPOT_VOLTAR, SPOT_TOCAR, SPOT_ANTERIOR,
       SPOT_PROXIMA, SPOT_TEXTO, SPOT_TECLA, SPOT_TECLADO, SPOT_AMPLIAR };

// Teclado do painel: o mesmo desenho do teclado da senha do Wi-Fi (4 fileiras de 10 + a fileira de baixo com 5 teclas).
static const char* const LUME_SPOT_TECLAS[3][4] = {
    {"1234567890", "qwertyuiop", "asdfghjkl-", "zxcvbnm_.@"},
    {"1234567890", "QWERTYUIOP", "ASDFGHJKL-", "ZXCVBNM_.@"},
    {"1234567890", "!\"#$%&'()*", "+,/:;<=>?[", "\\]^`{|}~-_"}};
static inline const char* lume_spot_especial(int pag, int k) {
    return k == 0 ? (pag == 1 ? "abc" : "ABC") : k == 1 ? (pag == 2 ? "abc" : "#+=") : k == 2 ? "Espaço" : k == 3 ? "Apagar" : "Entrar";
}

struct LumeSpotSaida {      // o que um quadro de um controle pede ao Spotify
    int acao;               // SPOT_*
    int mexeu;              // o ponteiro andou: mandar o movimento
    int rolar;              // roda do mouse, em pixels da página (+ desce)
    char texto[4];          // SPOT_TEXTO: uma letra
    const char* tecla;      // SPOT_TECLA: "Backspace" ou "Enter"
};

struct LumeSpotCtl {
    int aberto;                     // painel na tela
    int porta;                      // controle que abriu (só ele deixa de ir para o jogo)
    int soltar;                     // esperando soltar todos os botões desse controle antes de aceitar outro aperto
    int grande;                     // ampliado (R3); continua assim ao esconder e abrir de novo
    int teclado, kbPag, kbLin, kbCol;
    float px, py;                   // ponteiro, em pixels da página
    float rolarResto;
    uint32_t ant[LUME_SPOT_PORTAS]; // botões do quadro anterior, por controle
    uint32_t ms;                    // hora do quadro anterior (para a velocidade do ponteiro)
    uint32_t repDir, repMs;         // direção segurada no teclado e quando ela repete
    uint32_t ignora;                // botões apertados antes de o painel valer: soltá-los não conta
};

static inline void lume_spot_ctl_init(LumeSpotCtl* c) {
    memset(c, 0, sizeof *c); c->porta = -1; c->px = LUME_SPOT_PW / 2; c->py = LUME_SPOT_PH / 3; c->kbLin = 1;
}

// Um controle, um quadro. raw = botões ORBIS_PAD_*; lx, ly, rx, ry = analógicos de -128 a 127; agora = milissegundos.
// Devolve a ação principal (a mesma de s->acao).
static inline int lume_spot_botoes(LumeSpotCtl* c, int porta, uint32_t raw, int lx, int ly, int rx, int ry, uint32_t agora, LumeSpotSaida* s) {
    memset(s, 0, sizeof *s);
    if (porta < 0 || porta >= LUME_SPOT_PORTAS) return SPOT_NADA;
    uint32_t antes = c->ant[porta], novo = raw & ~antes, solto = antes & ~raw & ~c->ignora; c->ant[porta] = raw;
    if (porta == c->porta) c->ignora &= raw;   // botões que já estavam apertados ao abrir: soltar não conta
    bool combo = (raw & LUME_SPOT_COMBO) == LUME_SPOT_COMBO && (novo & LUME_SPOT_COMBO);
    if (!c->aberto) {
        if (c->soltar && porta == c->porta) { if (!raw) { c->soltar = 0; c->porta = -1; } return SPOT_NADA; }
        if (combo) { c->aberto = 1; c->porta = porta; c->soltar = 1; c->teclado = 0; c->ms = agora; return s->acao = SPOT_ABRIU; }
        return SPOT_NADA;
    }
    if (porta != c->porta) return SPOT_NADA;
    int dt = (int)(agora - c->ms); c->ms = agora; if (dt < 0 || dt > 100) dt = 16;
    if (combo) { c->aberto = 0; c->teclado = 0; c->soltar = 1; return s->acao = SPOT_FECHOU; }
    // acabou de abrir: espera soltar OPTIONS e SHARE (o resto do controle já vale no quadro seguinte)
    if (c->soltar) { if (!(raw & LUME_SPOT_COMBO)) { c->soltar = 0; c->ignora = raw; } return SPOT_NADA; }
    // um dos dois botões da combinação apertado: a pessoa está montando a combinação para esconder; nada mais vale
    if (raw & LUME_SPOT_COMBO) return SPOT_NADA;
    const uint32_t DIRS = ORBIS_PAD_BUTTON_UP | ORBIS_PAD_BUTTON_DOWN | ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT;
    if (c->teclado) {
        // direcional com repetição: anda uma tecla ao apertar e, segurado, outra a cada 90 ms depois de 350 ms
        uint32_t d = raw & DIRS, anda = novo & DIRS;
        if (!d) c->repDir = 0;
        else if (!anda) { if (d == c->repDir && (int)(agora - c->repMs) >= 0) { anda = d; c->repMs = agora + 90; } }
        else { c->repDir = d; c->repMs = agora + 350; }
        if (anda & ORBIS_PAD_BUTTON_UP) { if (c->kbLin > 0) c->kbLin--; }
        else if (anda & ORBIS_PAD_BUTTON_DOWN) { if (c->kbLin < 4) c->kbLin++; }
        else if (anda & ORBIS_PAD_BUTTON_LEFT) c->kbCol = c->kbLin == 4 ? (c->kbCol / 2 + 4) % 5 * 2 : (c->kbCol + 9) % 10;
        else if (anda & ORBIS_PAD_BUTTON_RIGHT) c->kbCol = c->kbLin == 4 ? (c->kbCol / 2 + 1) % 5 * 2 : (c->kbCol + 1) % 10;
        if (novo & ORBIS_PAD_BUTTON_CIRCLE) { c->teclado = 0; return s->acao = SPOT_TECLADO; }
        if (novo & ORBIS_PAD_BUTTON_SQUARE) { s->tecla = "Backspace"; return s->acao = SPOT_TECLA; }
        if (novo & (ORBIS_PAD_BUTTON_L1 | ORBIS_PAD_BUTTON_TRIANGLE)) { c->kbPag = c->kbPag == 1 ? 0 : 1; return s->acao = SPOT_TECLADO; }
        if (novo & ORBIS_PAD_BUTTON_R1) { c->kbPag = c->kbPag == 2 ? 0 : 2; return s->acao = SPOT_TECLADO; }
        if (novo & ORBIS_PAD_BUTTON_CROSS) {
            if (c->kbLin < 4) { s->texto[0] = LUME_SPOT_TECLAS[c->kbPag][c->kbLin][c->kbCol]; return s->acao = SPOT_TEXTO; }
            switch (c->kbCol / 2) {
                case 0: c->kbPag = c->kbPag == 1 ? 0 : 1; return s->acao = SPOT_TECLADO;
                case 1: c->kbPag = c->kbPag == 2 ? 0 : 2; return s->acao = SPOT_TECLADO;
                case 2: s->texto[0] = ' '; return s->acao = SPOT_TEXTO;
                case 3: s->tecla = "Backspace"; return s->acao = SPOT_TECLA;
                default: s->tecla = "Enter"; return s->acao = SPOT_TECLA;
            }
        }
        return s->acao = anda ? SPOT_TECLADO : SPOT_NADA;   // SPOT_TECLADO: só redesenhar
    }
    // ponteiro: analógico esquerdo (zona morta de 24, mais rápido quanto mais inclinado) e direcional (devagar, preciso)
    float vx = 0, vy = 0;
    if (lx > 24 || lx < -24) vx = (lx - (lx > 0 ? 24 : -24)) / 104.0f;
    if (ly > 24 || ly < -24) vy = (ly - (ly > 0 ? 24 : -24)) / 104.0f;
    vx *= vx < 0 ? -vx : vx; vy *= vy < 0 ? -vy : vy;           // curva: pouco inclinado = bem devagar
    float rapido = 1.4f * dt, devagar = 0.25f * dt;              // pixels da página por milissegundo
    float dx = vx * rapido, dy = vy * rapido;
    if (raw & ORBIS_PAD_BUTTON_LEFT) dx -= devagar; if (raw & ORBIS_PAD_BUTTON_RIGHT) dx += devagar;
    if (raw & ORBIS_PAD_BUTTON_UP) dy -= devagar; if (raw & ORBIS_PAD_BUTTON_DOWN) dy += devagar;
    if (dx != 0 || dy != 0) {
        float ox = c->px, oy = c->py; c->px += dx; c->py += dy;
        int pw, ph; lume_spot_pagina(c->grande, &pw, &ph);
        if (c->px < 0) c->px = 0; if (c->px > pw - 1) c->px = pw - 1;
        if (c->py < 0) c->py = 0; if (c->py > ph - 1) c->py = ph - 1;
        s->mexeu = (int)ox != (int)c->px || (int)oy != (int)c->py;
    }
    if (ry > 24 || ry < -24) { c->rolarResto += (ry - (ry > 0 ? 24 : -24)) / 104.0f * 1.6f * dt; int r = (int)c->rolarResto; if (r) { s->rolar = r; c->rolarResto -= r; } }
    else c->rolarResto = 0;
    if (novo & ORBIS_PAD_BUTTON_CROSS) return s->acao = SPOT_CLIQUE_DESCE;
    if (solto & ORBIS_PAD_BUTTON_CROSS) return s->acao = SPOT_CLIQUE_SOBE;
    if (novo & ORBIS_PAD_BUTTON_CIRCLE) return s->acao = SPOT_VOLTAR;
    if (novo & ORBIS_PAD_BUTTON_TRIANGLE) { c->teclado = 1; c->kbPag = 0; c->kbLin = 1; c->kbCol = 0; c->repDir = 0; return s->acao = SPOT_TECLADO; }
    if (novo & ORBIS_PAD_BUTTON_SQUARE) return s->acao = SPOT_TOCAR;
    if (novo & ORBIS_PAD_BUTTON_L1) return s->acao = SPOT_ANTERIOR;
    if (novo & ORBIS_PAD_BUTTON_R1) return s->acao = SPOT_PROXIMA;
    if (novo & ORBIS_PAD_BUTTON_R3) {   // amplia ou volta ao painel: o ponteiro fica no mesmo lugar da página, em proporção
        int ow, oh, nw, nh; lume_spot_pagina(c->grande, &ow, &oh); c->grande = !c->grande; lume_spot_pagina(c->grande, &nw, &nh);
        c->px = c->px * nw / ow; c->py = c->py * nh / oh; s->mexeu = 1; return s->acao = SPOT_AMPLIAR;
    }
    return SPOT_NADA;
}
// Os botões deste controle vão para o jogo? (não: painel aberto por ele, ou a combinação ainda apertada)
static inline bool lume_spot_consome(const LumeSpotCtl* c, int porta) { return porta == c->porta && (c->aberto || c->soltar); }

// ---- o Spotify no Chrome sem janela (lume_spotify.cpp)
struct LumeSpotEstado {
    int ligado;          // Ajustes > Modo TV > Spotify
    int pronto;          // a página está aparecendo
    char aviso[200];     // o que dizer no painel enquanto não está pronto ("Instale o navegador na aba TV"...)
    uint32_t versao;     // muda a cada imagem nova da página (o painel só redesenha quando muda)
};
#ifdef __cplusplus
extern "C" {
#endif
void lume_spotify_ligar(int ligado);     // Ajustes e abertura do Lume: sobe ou fecha o Chrome (fica rodando entre aberturas do Lume)
void lume_spotify_painel(int aberto);    // painel na tela (pede imagens) ou escondido (nenhuma imagem, a música continua)
void lume_spotify_saida(const LumeSpotSaida* s, const LumeSpotCtl* c);   // manda ao Chrome o que o controle pediu
void lume_spotify_estado(LumeSpotEstado* out);
// Última imagem da página, no tamanho de lume_spot_imagem_tam(grande) (0x00RRGGBB), ou nulo se ainda não chegou nenhuma.
// *versao muda quando chega uma imagem nova. Só uma tela desenha por vez (menu ou jogo): não chame de duas threads juntas.
const uint32_t* lume_spotify_imagem(int grande, uint32_t* versao);
// Muda quando chega imagem nova da página (sem copiar: pode ser chamada da thread do emulador).
uint32_t lume_spotify_novidade(void);
#ifdef __cplusplus
}
#endif
