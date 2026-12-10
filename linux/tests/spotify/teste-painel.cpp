// Painel do Spotify completo (linux/app/compat/lume_spotify.h e .cpp), com dados inventados e um Chrome de mentira
// (web-falso.cpp anota cada pedido no lugar do lume_web.cpp):
//  - OPTIONS sozinho ou SHARE sozinho NÃO abrem; os dois juntos abrem uma vez e a mesma combinação esconde;
//  - enquanto o painel está aberto os botões desse controle não vão para o jogo; os dos outros controles vão;
//  - analógico e direcional andam com o ponteiro (sem sair da página); X aperta e solta o clique no ponteiro;
//    analógico direito rola; Bola volta; Quadrado toca/pausa; L1/R1 música anterior/próxima;
//  - Triângulo abre o teclado: direcional escolhe (com repetição), X escreve, R1 símbolos, Quadrado apaga, Entrar, Bola fecha;
//  - o Chrome só sobe com o Spotify ligado e o navegador instalado; escondido, nenhuma imagem é pedida.
// Uso: teste-painel PASTA-TEMPORÁRIA
#include "lume_spotify.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

static int falhas = 0;
#define CONFERE(c, m) do { if (c) printf("ok: %s\n", m); else { printf("FALHOU: %s\n", m); falhas++; } } while (0)
static const uint32_t OPT = ORBIS_PAD_BUTTON_OPTIONS, SHARE = ORBIS_PAD_BUTTON_TOUCH_PAD, X = ORBIS_PAD_BUTTON_CROSS,
    BOLA = ORBIS_PAD_BUTTON_CIRCLE, QUAD = ORBIS_PAD_BUTTON_SQUARE, TRI = ORBIS_PAD_BUTTON_TRIANGLE, L1 = ORBIS_PAD_BUTTON_L1,
    R1 = ORBIS_PAD_BUTTON_R1, R3 = ORBIS_PAD_BUTTON_R3, ESQ = ORBIS_PAD_BUTTON_LEFT, DIR = ORBIS_PAD_BUTTON_RIGHT, CIMA = ORBIS_PAD_BUTTON_UP, BAIXO = ORBIS_PAD_BUTTON_DOWN;

extern char web_registro[8192];   // web-falso.cpp
extern int web_quadros_ligados, web_rodando_falso;
static bool registrou(const char* t) { return strstr(web_registro, t) != nullptr; }

static uint32_t agora = 1000;
static int aperta(LumeSpotCtl* c, int porta, uint32_t raw, LumeSpotSaida* s, int lx = 0, int ly = 0, int rx = 0, int ry = 0) {
    agora += 16; return lume_spot_botoes(c, porta, raw, lx, ly, rx, ry, agora, s);
}
static int toque(LumeSpotCtl* c, uint32_t b, LumeSpotSaida* s) { int a = aperta(c, 0, b, s); LumeSpotSaida z; aperta(c, 0, 0, &z); return a; }

int main(int argc, char** argv) {
    const char* tmp = argc > 1 ? argv[1] : "/tmp";
    LumeSpotCtl c; lume_spot_ctl_init(&c); LumeSpotSaida s; int a, abriu = 0;

    // 1. OPTIONS sozinho (o "Start" do jogo) e SHARE sozinho, segurados: nada
    for (int i = 0; i < 30; i++) abriu += aperta(&c, 0, OPT, &s) == SPOT_ABRIU; aperta(&c, 0, 0, &s);
    for (int i = 0; i < 30; i++) abriu += aperta(&c, 0, SHARE, &s) == SPOT_ABRIU; aperta(&c, 0, 0, &s);
    CONFERE(!abriu && !c.aberto && !lume_spot_consome(&c, 0), "OPTIONS sozinho e SHARE sozinho não abrem o painel");

    // 2. os dois (um depois do outro, como a mão faz), segurados: abre uma vez
    a = aperta(&c, 0, OPT, &s); abriu += a == SPOT_ABRIU;
    a = aperta(&c, 0, OPT | SHARE, &s); abriu += a == SPOT_ABRIU; int quando = a == SPOT_ABRIU;
    for (int i = 0; i < 20; i++) abriu += aperta(&c, 0, OPT | SHARE, &s) == SPOT_ABRIU;
    CONFERE(abriu == 1 && quando && c.aberto, "OPTIONS + SHARE abrem o painel uma vez, quando o segundo entra");
    CONFERE(lume_spot_consome(&c, 0) && !lume_spot_consome(&c, 1), "painel aberto: o controle 1 sai do jogo e o 2 continua jogando");
    CONFERE(aperta(&c, 0, X, &s) == SPOT_NADA, "antes de soltar OPTIONS e SHARE nada vale");
    aperta(&c, 0, 0, &s);
    CONFERE(aperta(&c, 1, OPT | SHARE, &s) == SPOT_NADA && c.porta == 0 && c.aberto, "o controle 2 não mexe no painel aberto pelo 1");
    aperta(&c, 1, 0, &s);

    // 3. ponteiro: analógico (rápido) e direcional (devagar), sempre dentro da página
    float x0 = c.px, y0 = c.py;
    for (int i = 0; i < 10; i++) aperta(&c, 0, 0, &s, 127, 0);
    CONFERE(c.px > x0 + 100 && c.py == y0 && s.mexeu, "analógico para a direita anda com o ponteiro");
    float x1 = c.px; aperta(&c, 0, 0, &s, 15, -15);
    CONFERE(c.px == x1 && !s.mexeu, "analógico quase parado (zona morta) não mexe");
    for (int i = 0; i < 10; i++) aperta(&c, 0, ESQ, &s); aperta(&c, 0, 0, &s);
    CONFERE(c.px < x1 && c.px > x1 - 60, "direcional anda devagar (ajuste fino)");
    for (int i = 0; i < 400; i++) aperta(&c, 0, 0, &s, 127, 127);
    CONFERE(c.px == LUME_SPOT_PW - 1 && c.py == LUME_SPOT_PH - 1, "o ponteiro não sai da página");
    for (int i = 0; i < 400; i++) aperta(&c, 0, 0, &s, -128, -128);
    CONFERE(c.px == 0 && c.py == 0, "nem pelo outro canto");
    for (int i = 0; i < 6; i++) aperta(&c, 0, 0, &s, 127, 127);

    // 4. botões
    CONFERE(aperta(&c, 0, X, &s) == SPOT_CLIQUE_DESCE && aperta(&c, 0, X, &s) == SPOT_NADA && aperta(&c, 0, 0, &s) == SPOT_CLIQUE_SOBE, "X aperta e solta o clique (segurar não repete)");
    CONFERE(toque(&c, BOLA, &s) == SPOT_VOLTAR, "Bola volta uma página");
    CONFERE(toque(&c, QUAD, &s) == SPOT_TOCAR, "Quadrado toca ou pausa");
    CONFERE(toque(&c, L1, &s) == SPOT_ANTERIOR && toque(&c, R1, &s) == SPOT_PROXIMA, "L1 e R1: música anterior e próxima");
    int rolou = 0; for (int i = 0; i < 10; i++) { aperta(&c, 0, 0, &s, 0, 0, 0, 127); rolou += s.rolar; }
    CONFERE(rolou > 100, "analógico direito rola a página para baixo");
    rolou = 0; for (int i = 0; i < 10; i++) { aperta(&c, 0, 0, &s, 0, 0, 0, -128); rolou += s.rolar; }
    CONFERE(rolou < -100, "e para cima");

    // 4b. R3 amplia (página deitada) e volta ao painel; o ponteiro fica no mesmo ponto da página, em proporção
    for (int i = 0; i < 400; i++) aperta(&c, 0, 0, &s, 127, 127);   // canto de baixo à direita
    CONFERE(toque(&c, R3, &s) == SPOT_AMPLIAR && c.grande && c.px > LUME_SPOT_GPW - 4 && c.py > LUME_SPOT_GPH - 4, "R3 amplia e o ponteiro continua no canto");
    for (int i = 0; i < 400; i++) aperta(&c, 0, 0, &s, 127, 127);
    CONFERE(c.px == LUME_SPOT_GPW - 1 && c.py == LUME_SPOT_GPH - 1, "ampliado, o ponteiro anda pela página maior");
    CONFERE(toque(&c, R3, &s) == SPOT_AMPLIAR && !c.grande && c.px <= LUME_SPOT_PW && c.py <= LUME_SPOT_PH, "R3 de novo volta ao painel lateral");
    toque(&c, R3, &s); aperta(&c, 0, OPT | SHARE, &s); aperta(&c, 0, 0, &s); aperta(&c, 0, OPT | SHARE, &s); aperta(&c, 0, 0, &s);
    CONFERE(c.aberto && c.grande, "esconder e abrir de novo mantém o tamanho escolhido");
    toque(&c, R3, &s);

    // 5. teclado
    CONFERE(toque(&c, TRI, &s) == SPOT_TECLADO && c.teclado && c.kbLin == 1 && c.kbCol == 0, "Triângulo abre o teclado na letra q");
    a = toque(&c, X, &s); CONFERE(a == SPOT_TEXTO && !strcmp(s.texto, "q"), "X escreve a letra marcada");
    toque(&c, DIR, &s); toque(&c, DIR, &s); a = toque(&c, X, &s); CONFERE(a == SPOT_TEXTO && !strcmp(s.texto, "e"), "direita duas vezes: e");
    aperta(&c, 0, DIR, &s); int passos = 0; for (int i = 0; i < 40; i++) { int k = c.kbCol; aperta(&c, 0, DIR, &s); passos += c.kbCol != k; } aperta(&c, 0, 0, &s);
    CONFERE(passos >= 3 && passos <= 7, "direita segurada repete (devagar no começo)");
    toque(&c, R1, &s); CONFERE(c.kbPag == 2, "R1: símbolos");
    toque(&c, L1, &s); CONFERE(c.kbPag == 1, "L1: maiúsculas");
    c.kbCol = 0; c.kbLin = 1; a = toque(&c, X, &s); CONFERE(a == SPOT_TEXTO && !strcmp(s.texto, "Q"), "maiúscula: Q");
    a = toque(&c, QUAD, &s); CONFERE(a == SPOT_TECLA && !strcmp(s.tecla, "Backspace"), "Quadrado apaga");
    for (int i = 0; i < 4; i++) toque(&c, BAIXO, &s); c.kbCol = 8; a = toque(&c, X, &s); CONFERE(a == SPOT_TECLA && !strcmp(s.tecla, "Enter"), "Entrar manda Enter");
    c.kbCol = 4; a = toque(&c, X, &s); CONFERE(a == SPOT_TEXTO && !strcmp(s.texto, " "), "Espaço");
    float px = c.px; aperta(&c, 0, 0, &s, 127, 0); CONFERE(c.px == px, "com o teclado aberto o analógico não mexe no ponteiro");
    CONFERE(toque(&c, BOLA, &s) == SPOT_TECLADO && !c.teclado && c.aberto, "Bola fecha só o teclado");

    // 6. esconder: a mesma combinação; o controle volta ao jogo depois de soltar
    aperta(&c, 0, SHARE, &s); CONFERE(s.acao == SPOT_NADA && c.aberto, "montando a combinação: SHARE sozinho não faz nada");
    CONFERE(aperta(&c, 0, SHARE | OPT, &s) == SPOT_FECHOU && !c.aberto, "OPTIONS + SHARE escondem o painel");
    CONFERE(lume_spot_consome(&c, 0), "escondeu, mas os botões ainda apertados não vão para o jogo");
    aperta(&c, 0, X, &s); CONFERE(lume_spot_consome(&c, 0), "continua fora do jogo até soltar tudo");
    aperta(&c, 0, 0, &s); CONFERE(!lume_spot_consome(&c, 0) && c.porta == -1, "soltou: o controle volta ao jogo");
    CONFERE(aperta(&c, 0, X, &s) == SPOT_NADA, "escondido: X volta a ser do jogo");
    aperta(&c, 0, 0, &s);
    aperta(&c, 0, OPT | SHARE, &s); aperta(&c, 0, 0, &s); toque(&c, TRI, &s);
    CONFERE(c.aberto && c.teclado && aperta(&c, 0, OPT | SHARE, &s) == SPOT_FECHOU && !c.teclado, "com o teclado aberto, a combinação esconde tudo");
    aperta(&c, 0, 0, &s);

    // 7. o Spotify com o Chrome de mentira
    char chrome[300]; snprintf(chrome, sizeof chrome, "%s/chrome", tmp); remove(chrome);
    setenv("LUME_CHROME", chrome, 1); setenv("LUME_SPOTIFY_URL", "http://example.invalid/spotify-teste", 1); setenv("LUME_SPOTIFY_PERFIL", tmp, 1);
    LumeSpotEstado e;
    lume_spotify_estado(&e); CONFERE(!e.ligado && strstr(e.aviso, "Ajustes"), "desligado: o painel diz para ligar em Ajustes");
    lume_spotify_ligar(1); lume_spotify_estado(&e);
    CONFERE(e.ligado && !registrou("iniciar") && strstr(e.aviso, "aba TV"), "sem o navegador instalado: não sobe nada e diz onde instalar");
    FILE* f = fopen(chrome, "w"); fputs("#!/bin/sh\n", f); fclose(f); chmod(chrome, 0755);
    lume_spotify_painel(1);
    CONFERE(registrou("iniciar http://example.invalid/spotify-teste 900x1180") && web_quadros_ligados, "painel aberto: o navegador sobe com a página do Spotify e manda imagens");
    uint32_t v0 = 0, v1 = 0; const uint32_t* img = lume_spotify_imagem(0, &v0); img = lume_spotify_imagem(0, &v1);
    CONFERE(img && img[0] == 0x00ABCDEF && v1 == v0, "a imagem da página chega ao painel, e a versão só muda com imagem nova");
    web_registro[0] = 0;
    LumeSpotCtl p; lume_spot_ctl_init(&p); p.aberto = 1; p.porta = 0; p.px = 120; p.py = 340;
    LumeSpotSaida o; memset(&o, 0, sizeof o); o.mexeu = 1; o.acao = SPOT_CLIQUE_DESCE; lume_spotify_saida(&o, &p);
    o.mexeu = 0; o.acao = SPOT_CLIQUE_SOBE; lume_spotify_saida(&o, &p);
    CONFERE(registrou("mouse 120 340 0;mouse 120 340 1;mouse 120 340 2;"), "o clique vai para onde está o ponteiro");
    o.acao = SPOT_TOCAR; lume_spotify_saida(&o, &p); CONFERE(registrou("control-button-playpause"), "Quadrado aperta o tocar/pausar do Spotify");
    o.acao = SPOT_PROXIMA; lume_spotify_saida(&o, &p); CONFERE(registrou("control-button-skip-forward"), "R1 passa a música");
    o.acao = SPOT_TEXTO; strcpy(o.texto, "a"); lume_spotify_saida(&o, &p); o.acao = SPOT_TECLA; o.tecla = "Enter"; lume_spotify_saida(&o, &p);
    CONFERE(registrou("texto a;") && registrou("tecla Enter;"), "o teclado escreve na página");
    p.grande = 1; o.acao = SPOT_AMPLIAR; lume_spotify_saida(&o, &p); CONFERE(registrou("tamanho 1600x900;"), "ampliar deita a página (1600 x 900)");
    p.grande = 0; lume_spotify_saida(&o, &p); CONFERE(registrou("tamanho 900x1180;"), "e voltar ao painel a deixa em pé de novo");
    int gw, gh; lume_spot_imagem_tam(1, &gw, &gh); img = lume_spotify_imagem(1, &v1);
    CONFERE(img && img[(size_t)gw * gh - 1] == 0x00ABCDEF, "a imagem ampliada vem no tamanho grande");
    o.acao = SPOT_NADA; o.rolar = 90; lume_spotify_saida(&o, &p); CONFERE(registrou("rolar 120 340 90;"), "rolar a página");
    lume_spotify_painel(0); CONFERE(!web_quadros_ligados && !registrou("parar"), "escondido: nenhuma imagem, e o navegador continua (a música não para)");
    lume_spotify_ligar(0); CONFERE(registrou("parar"), "desligado em Ajustes: o navegador fecha");

    printf(falhas ? "%d falha(s)\n" : "painel do Spotify: tudo certo\n", falhas);
    return falhas ? 1 : 0;
}
