// Painel do Spotify (linux/app/compat/lume_spotify.h e .cpp), com dados inventados e um lume-spotify de mentira:
//  - só L1 + L2 + R1 + R2 NÃO abre (a pessoa aperta isso esperando o jogo); os 6 juntos (com X e Bola) abrem uma vez;
//  - enquanto o painel está aberto os botões desse controle não vão para o jogo; os dos outros controles vão;
//  - X, setas e Bola só valem depois de soltar a combinação, e não com um gatilho apertado;
//  - a mesma combinação (ou Bola) fecha, e o controle volta ao jogo depois de soltar;
//  - a leitura do "lume-spotify estado" e a thread: lê com o painel aberto, manda os comandos e dorme com ele fechado.
// Uso: teste-painel PASTA-TEMPORÁRIA
#include "lume_spotify.h"
#include <stdio.h>
#include <sys/stat.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static int falhas = 0;
#define CONFERE(c, m) do { if (c) printf("ok: %s\n", m); else { printf("FALHOU: %s\n", m); falhas++; } } while (0)
static const uint32_t L1 = ORBIS_PAD_BUTTON_L1, L2 = ORBIS_PAD_BUTTON_L2, R1 = ORBIS_PAD_BUTTON_R1, R2 = ORBIS_PAD_BUTTON_R2,
    X = ORBIS_PAD_BUTTON_CROSS, BOLA = ORBIS_PAD_BUTTON_CIRCLE, ESQ = ORBIS_PAD_BUTTON_LEFT, DIR = ORBIS_PAD_BUTTON_RIGHT,
    CIMA = ORBIS_PAD_BUTTON_UP, BAIXO = ORBIS_PAD_BUTTON_DOWN;
static const uint32_t GATILHOS = L1 | L2 | R1 | R2, SEIS = GATILHOS | X | BOLA;

static int linhas(const char* arq, const char* palavra) {
    FILE* f = fopen(arq, "r"); if (!f) return 0; char l[256]; int n = 0;
    while (fgets(l, sizeof l, f)) if (!strncmp(l, palavra, strlen(palavra))) n++;
    fclose(f); return n;
}

int main(int argc, char** argv) {
    const char* tmp = argc > 1 ? argv[1] : "/tmp";
    LumeSpotCtl c; lume_spot_ctl_init(&c); int a, abriu = 0;

    // 1. só os quatro gatilhos, segurados por um tempo: nada
    for (int i = 0; i < 30; i++) abriu += lume_spot_botoes(&c, 0, GATILHOS) == SPOT_ABRIU;
    lume_spot_botoes(&c, 0, 0);
    CONFERE(!abriu && !c.aberto && !lume_spot_consome(&c, 0), "L1 + L2 + R1 + R2 sozinhos não abrem o painel");

    // 2. os seis, apertados um a um (como a mão faz), e segurados: abre uma vez, na hora que o sexto entra
    uint32_t ordem[6] = {L1, R1, L2, R2, X, BOLA}, raw = 0; int quando = -1;
    for (int i = 0; i < 6; i++) { raw |= ordem[i]; a = lume_spot_botoes(&c, 0, raw); if (a == SPOT_ABRIU) { abriu++; quando = i; } }
    for (int i = 0; i < 20; i++) abriu += lume_spot_botoes(&c, 0, SEIS) == SPOT_ABRIU;
    CONFERE(abriu == 1 && quando == 5 && c.aberto, "os 6 botões juntos abrem o painel uma vez, no sexto");
    CONFERE(lume_spot_consome(&c, 0) && !lume_spot_consome(&c, 1), "painel aberto: o controle 1 sai do jogo e o 2 continua jogando");

    // 3. soltando a combinação: X/Bola que ainda estavam apertados não contam
    a = lume_spot_botoes(&c, 0, X | BOLA); CONFERE(a == SPOT_NADA && c.aberto, "soltar os gatilhos com X e Bola ainda apertados não fecha nem toca");
    lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 0, X) == SPOT_TOCAR, "X toca ou pausa"); lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 0, ESQ) == SPOT_ANTERIOR, "esquerda volta uma música"); lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 0, DIR) == SPOT_PROXIMA, "direita passa a música"); lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 0, CIMA) == SPOT_MAIS && (lume_spot_botoes(&c, 0, 0), lume_spot_botoes(&c, 0, BAIXO)) == SPOT_MENOS, "cima e baixo mudam o volume");
    lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 0, X) == SPOT_TOCAR && lume_spot_botoes(&c, 0, X) == SPOT_NADA, "segurar X não repete");
    lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 1, SEIS) == SPOT_NADA && c.porta == 0, "o controle 2 não mexe no painel aberto pelo 1");

    // 4. montando a combinação para fechar: com um gatilho apertado, X e Bola não tocam nem fecham antes da hora
    raw = 0; int tocou = 0, fechou = 0;
    for (int i = 0; i < 6; i++) { raw |= ordem[i]; a = lume_spot_botoes(&c, 0, raw); tocou += a == SPOT_TOCAR; if (a == SPOT_FECHOU) { fechou++; quando = i; } }
    CONFERE(fechou == 1 && quando == 5 && !tocou && !c.aberto, "a mesma combinação fecha o painel (sem tocar no caminho)");
    CONFERE(lume_spot_consome(&c, 0), "fechou, mas os botões ainda apertados não vão para o jogo");
    lume_spot_botoes(&c, 0, BOLA); CONFERE(lume_spot_consome(&c, 0), "continua fora do jogo até soltar tudo");
    lume_spot_botoes(&c, 0, 0); CONFERE(!lume_spot_consome(&c, 0) && c.porta == -1, "soltou: o controle volta ao jogo");

    // 5. Bola sozinha fecha
    raw = 0; for (int i = 0; i < 6; i++) { raw |= ordem[i]; lume_spot_botoes(&c, 0, raw); } lume_spot_botoes(&c, 0, 0);
    CONFERE(c.aberto && lume_spot_botoes(&c, 0, BOLA) == SPOT_FECHOU && !c.aberto, "Bola sozinha também fecha");
    lume_spot_botoes(&c, 0, 0);
    CONFERE(lume_spot_botoes(&c, 0, X) == SPOT_NADA && !lume_spot_consome(&c, 0), "fechado: X volta a ser do jogo");

    // 6. leitura do estado
    LumeSpotEstado e; memset(&e, 0, sizeof e);
    lume_spotify_ler("ligado=1\nconectado=1\ntocando=0\nvolume=135\ntitulo=Música Teste\r\nartista=Artista Inventado\nlixo\n", &e);
    CONFERE(e.ligado && e.conectado && !e.tocando && e.volume == 100 && !strcmp(e.titulo, "Música Teste") && !strcmp(e.artista, "Artista Inventado"), "lê o estado (volume limitado a 100, sem \\r)");
    lume_spotify_ler("ligado=0\naviso=O Spotify está desligado\n", &e);
    CONFERE(!e.ligado && e.volume == -1 && !e.titulo[0] && !strcmp(e.aviso, "O Spotify está desligado"), "estado desligado limpa a música anterior");

    // 7. a thread, com o lume-spotify de mentira (anota cada chamada)
    char prog[300], reg[300]; snprintf(prog, sizeof prog, "%s/lume-spotify", tmp); snprintf(reg, sizeof reg, "%s/chamadas.txt", tmp);
    FILE* f = fopen(prog, "w");
    fprintf(f, "#!/bin/sh\necho \"$1\" >> '%s'\n[ \"$1\" = estado ] && printf 'ligado=1\\nconectado=1\\ntocando=1\\nvolume=40\\ntitulo=Música Teste\\nartista=Artista Inventado\\n'\nexit 0\n", reg);
    fclose(f); chmod(prog, 0755); remove(reg); setenv("LUME_SPOTIFY", prog, 1);
    lume_spotify_painel(1); usleep(2600000);
    lume_spotify_estado(&e);
    CONFERE(!strcmp(e.titulo, "Música Teste") && e.tocando && e.volume == 40, "painel aberto: a thread lê a música do lume-spotify");
    int lidas = linhas(reg, "estado"); CONFERE(lidas >= 2 && lidas <= 5, "painel aberto: lê cerca de 1 vez por segundo");
    lume_spotify_comando(SPOT_PROXIMA); lume_spotify_comando(SPOT_MAIS); usleep(600000);
    CONFERE(linhas(reg, "proxima") == 1 && linhas(reg, "mais") == 1, "os comandos chegam ao lume-spotify");
    lume_spotify_painel(0); usleep(1500000); int antes = linhas(reg, ""); usleep(3000000);
    CONFERE(linhas(reg, "") == antes, "painel fechado: a thread dorme (nenhuma chamada em 3 s)");

    printf(falhas ? "%d falha(s)\n" : "painel do Spotify: tudo certo\n", falhas);
    return falhas ? 1 : 0;
}
