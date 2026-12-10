// Ver lume_spotify.h. O Chrome sem janela e a conversa com ele ficam em lume_web.cpp; aqui só a parte do Spotify:
// onde está o Chrome, que página abrir, o que cada botão faz na página e o aviso enquanto ela não aparece.
// Para os testes: LUME_CHROME (o programa), LUME_SPOTIFY_URL (página inventada no lugar do Spotify) e
// LUME_SPOTIFY_PERFIL (pasta do perfil do navegador).
#include "lume_spotify.h"
#include "lume_web.h"
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static pthread_mutex_t mtx = PTHREAD_MUTEX_INITIALIZER;
static int ligado = 0, aberto = 0, clicando = 0, grande = 0, imgGrande = -1;
static uint32_t imgVer = 0, webVer = 0; static uint32_t* img = nullptr; static bool temImg = false;

static const char* env(const char* k, const char* padrao) { const char* v = getenv(k); return v && *v ? v : padrao; }
static const char* chrome() { return env("LUME_CHROME", "/data/lume-tv/chrome/opt/google/chrome/chrome"); }
static const char* pagina() { return env("LUME_SPOTIFY_URL", "https://open.spotify.com/"); }
static const char* perfil() { return env("LUME_SPOTIFY_PERFIL", "/data/lume-tv/perfil-spotify"); }

static void sobe() {   // (com mtx) sobe o Chrome se ele estiver instalado e ainda não estiver rodando
    if (!ligado || access(chrome(), X_OK) != 0 || lume_web_rodando()) return;
    int pw, ph; lume_spot_pagina(grande, &pw, &ph);
    if (lume_web_iniciar(chrome(), perfil(), pagina(), pw, ph) != 0) printf("[spotify] o navegador não abriu\n");
    else printf("[spotify] navegador sem janela aberto (%s)\n", pagina());
    if (aberto) lume_web_quadros(1);
}

extern "C" void lume_spotify_ligar(int l) {
    pthread_mutex_lock(&mtx);
    ligado = l != 0;
    if (ligado) sobe();
    else { lume_web_parar(); temImg = false; imgVer++; printf("[spotify] desligado: navegador fechado\n"); }
    pthread_mutex_unlock(&mtx);
}

extern "C" void lume_spotify_painel(int a) {
    pthread_mutex_lock(&mtx);
    aberto = a != 0;
    if (aberto) sobe();                     // o navegador foi instalado depois, ou fechou sozinho
    if (!aberto && clicando) { lume_web_mouse(0, 0, 2); clicando = 0; }   // escondeu com o X apertado: solta o clique
    lume_web_quadros(aberto);               // escondido: nenhuma imagem (a música continua)
    pthread_mutex_unlock(&mtx);
}

// Os botões do player têm data-testid na página do Spotify.
static void botao(const char* id) {
    char js[300];
    snprintf(js, sizeof js, "(function(){var b=document.querySelector('[data-testid=\"%s\"]');if(b){b.click();return 1}return 0})()", id);
    lume_web_js(js);
}

extern "C" void lume_spotify_saida(const LumeSpotSaida* s, const LumeSpotCtl* c) {
    int x = (int)c->px, y = (int)c->py;
    pthread_mutex_lock(&mtx);
    if (s->mexeu) lume_web_mouse(x, y, 0);
    if (s->rolar) lume_web_rolar(x, y, s->rolar);
    switch (s->acao) {
        case SPOT_CLIQUE_DESCE: lume_web_mouse(x, y, 1); clicando = 1; break;
        case SPOT_CLIQUE_SOBE: lume_web_mouse(x, y, 2); clicando = 0; break;
        case SPOT_VOLTAR: lume_web_js("history.back()"); break;
        case SPOT_TOCAR: botao("control-button-playpause"); break;
        case SPOT_ANTERIOR: botao("control-button-skip-back"); break;
        case SPOT_PROXIMA: botao("control-button-skip-forward"); break;
        case SPOT_TEXTO: lume_web_texto(s->texto); break;
        case SPOT_TECLA: if (s->tecla) lume_web_tecla(s->tecla); break;
        case SPOT_AMPLIAR: {   // a página muda de tamanho (o Spotify se arruma sozinho, como numa janela maior)
            grande = c->grande; int pw, ph; lume_spot_pagina(grande, &pw, &ph); lume_web_tamanho(pw, ph);
            printf("[spotify] %s (%dx%d)\n", grande ? "ampliado" : "painel lateral", pw, ph); break;
        }
    }
    pthread_mutex_unlock(&mtx);
}

extern "C" const uint32_t* lume_spotify_imagem(int g, uint32_t* versao) {
    pthread_mutex_lock(&mtx);
    if (!img) img = (uint32_t*)malloc((size_t)LUME_SPOT_GIW * LUME_SPOT_GIH * 4);   // cabe os dois tamanhos
    if (g != imgGrande) { imgGrande = g; webVer = ~0u; }   // mudou o tamanho: refaz com a última imagem que chegou
    int iw, ih; lume_spot_imagem_tam(g, &iw, &ih);
    if (img && ligado && lume_web_quadro(img, iw, ih, &webVer)) { temImg = true; imgVer++; }
    if (versao) *versao = imgVer;
    const uint32_t* r = temImg ? img : nullptr;
    pthread_mutex_unlock(&mtx);
    return r;
}

extern "C" uint32_t lume_spotify_novidade(void) { return ligado ? lume_web_versao() : 0; }

extern "C" void lume_spotify_estado(LumeSpotEstado* e) {
    memset(e, 0, sizeof *e);
    pthread_mutex_lock(&mtx);
    e->ligado = ligado; e->pronto = ligado && temImg; e->versao = imgVer;
    const char* a = "";
    if (!ligado) a = "O Spotify está desligado. Ligue em Ajustes, na parte Modo TV.";
    else if (access(chrome(), X_OK) != 0) a = "Falta o navegador. Instale na aba TV, em Instalar o navegador.";
    else if (!lume_web_rodando() || !lume_web_conectado()) a = "Abrindo o Spotify…";
    else if (!temImg) a = "Carregando o Spotify…";
    snprintf(e->aviso, sizeof e->aviso, "%s", a);
    pthread_mutex_unlock(&mtx);
}
