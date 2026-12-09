// Lume no Linux: painel do Spotify por cima do jogo (Bartop).
//
// O som do Spotify vem do spotifyd (receptor Spotify Connect: o Bartop aparece como caixa de som no app do celular).
// Durante qualquer jogo, L1 + L2 + R1 + R2 + X + Bola juntos abrem um painel pequeno com a música atual, tocar/pausar,
// anterior/próxima e volume. O jogo NÃO para: o emulador continua rodando por baixo e só os botões do controle que
// abriu o painel deixam de ir para o jogo. A mesma combinação (ou só Bola, depois de soltar tudo) esconde o painel e devolve o controle.
//
// Quem fala com o spotifyd é o /usr/bin/lume-spotify (MPRIS pelo D-Bus, sem Web API e sem senha), chamado por uma
// thread própria que só trabalha com o painel aberto: fechado, ela dorme e não gasta processador.
//
// A parte dos botões (LumeSpotCtl) não depende de SDL nem de thread: o teste linux/tests/spotify a usa direto.
#pragma once
#include <stdint.h>
#include <string.h>
#include "orbis/orbis_compat.h"

// 6 botões juntos (pedido do dono): só L1, L2, R1 e R2 a pessoa às vezes aperta esperando o jogo
#define LUME_SPOT_COMBO (ORBIS_PAD_BUTTON_L1 | ORBIS_PAD_BUTTON_L2 | ORBIS_PAD_BUTTON_R1 | ORBIS_PAD_BUTTON_R2 | ORBIS_PAD_BUTTON_CROSS | ORBIS_PAD_BUTTON_CIRCLE)
#define LUME_SPOT_PORTAS 8

enum { SPOT_NADA, SPOT_ABRIU, SPOT_FECHOU, SPOT_TOCAR, SPOT_ANTERIOR, SPOT_PROXIMA, SPOT_MAIS, SPOT_MENOS };

struct LumeSpotCtl {
    int aberto;                     // painel na tela
    int porta;                      // controle que abriu (só ele deixa de ir para o jogo)
    int soltar;                     // esperando soltar todos os botões desse controle antes de aceitar outro aperto
    uint32_t ant[LUME_SPOT_PORTAS]; // botões do quadro anterior, por controle
};

static inline void lume_spot_ctl_init(LumeSpotCtl* c) { memset(c, 0, sizeof *c); c->porta = -1; }

// Um controle, um quadro. Devolve o que aconteceu (SPOT_*).
static inline int lume_spot_botoes(LumeSpotCtl* c, int porta, uint32_t raw) {
    if (porta < 0 || porta >= LUME_SPOT_PORTAS) return SPOT_NADA;
    uint32_t novo = raw & ~c->ant[porta]; c->ant[porta] = raw;
    bool combo = (raw & LUME_SPOT_COMBO) == LUME_SPOT_COMBO && (novo & LUME_SPOT_COMBO);
    if (!c->aberto) {
        if (c->soltar && porta == c->porta) { if (!raw) { c->soltar = 0; c->porta = -1; } return SPOT_NADA; }
        if (combo) { c->aberto = 1; c->porta = porta; c->soltar = 1; return SPOT_ABRIU; }
        return SPOT_NADA;
    }
    if (porta != c->porta) return SPOT_NADA;
    if (combo) { c->aberto = 0; c->soltar = 1; return SPOT_FECHOU; }
    if (c->soltar) { if (!raw) c->soltar = 0; return SPOT_NADA; }   // a combinação que abriu ainda está apertada
    // algum gatilho apertado = a pessoa está montando a combinação para fechar: X e Bola não valem sozinhos aí
    if (raw & (ORBIS_PAD_BUTTON_L1 | ORBIS_PAD_BUTTON_L2 | ORBIS_PAD_BUTTON_R1 | ORBIS_PAD_BUTTON_R2)) return SPOT_NADA;
    if (novo & ORBIS_PAD_BUTTON_CIRCLE) { c->aberto = 0; c->soltar = 1; return SPOT_FECHOU; }
    if (novo & ORBIS_PAD_BUTTON_CROSS) return SPOT_TOCAR;
    if (novo & ORBIS_PAD_BUTTON_LEFT) return SPOT_ANTERIOR;
    if (novo & ORBIS_PAD_BUTTON_RIGHT) return SPOT_PROXIMA;
    if (novo & ORBIS_PAD_BUTTON_UP) return SPOT_MAIS;
    if (novo & ORBIS_PAD_BUTTON_DOWN) return SPOT_MENOS;
    return SPOT_NADA;
}
// Os botões deste controle vão para o jogo? (não: painel aberto por ele, ou a combinação ainda apertada)
static inline bool lume_spot_consome(const LumeSpotCtl* c, int porta) { return porta == c->porta && (c->aberto || c->soltar); }

// ---- estado do Spotify (vem do lume-spotify estado) e a thread que conversa com ele
struct LumeSpotEstado {
    int ligado;          // o receptor (spotifyd) está rodando
    int conectado;       // um celular está mandando música
    int tocando;         // 1 tocando, 0 pausado
    int volume;          // 0 a 100; -1 = não informado
    char titulo[160], artista[160], aviso[160];
    uint32_t versao;     // muda a cada leitura nova: o painel só redesenha quando muda
};
#ifdef __cplusplus
extern "C" {
#endif
// Lê a saída do "lume-spotify estado" (linhas chave=valor). Sem SDL: usada também pelo teste.
void lume_spotify_ler(const char* texto, LumeSpotEstado* e);
void lume_spotify_painel(int aberto);    // painel abriu (começa a ler 1x por segundo) ou fechou (a thread dorme)
void lume_spotify_comando(int acao);     // SPOT_TOCAR, SPOT_ANTERIOR, SPOT_PROXIMA, SPOT_MAIS, SPOT_MENOS
void lume_spotify_estado(LumeSpotEstado* out);
#ifdef __cplusplus
}
#endif
