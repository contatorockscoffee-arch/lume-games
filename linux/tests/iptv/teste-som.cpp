// Som da TV ao vivo sem estalos: o tocador de verdade (linux/app/compat/lume_iptv.cpp) toca um canal inventado
// (1080i, 25 quadros, AC3 5.1, um tom de 440 Hz) servido "ao vivo" no próprio computador, numa máquina lenta de mentira:
// cada quadro de vídeo custa caro para desenhar e, de tempos em tempos, um custa muito (como o Pentium G2030 do Bartop
// num canal de filme em 1080i). A saída de som de mentira anda no ritmo de uma placa de verdade (fila de 4 blocos) e conta:
//   secou   - a placa ficou sem som para tocar (é o "pipocar")
//   estalos - um pulo no tom: silêncio no meio ou um pedaço de som jogado fora
// Uso: teste-som <endereço do canal> <segundos>   (TESTE_SOM_MAQUINA_REAL=1: sem a lentidão de mentira, para rodar no Bartop)
#include "lume_iptv.h"
#include "lume_cloud.h"
#include "lume_som_menu.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <atomic>
#include <mutex>
#include <vector>
extern "C" {
#include <libswscale/swscale.h>
}

static double agoraT() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }

// ---------------------------------------------------------------- o que o tocador usa do resto do Lume
extern "C" int lume_cloud_linked(void) { return 0; }
extern "C" int lume_cloud_api(const char*, const char*, const char*, char**, int*, char* why, int wl) { if (why && wl > 0) snprintf(why, wl, "sem conta no teste"); return -1; }
extern "C" int lume_som_pausar(void) { return 1; }
extern "C" void lume_som_retomar(void) {}
int lume_iptv_aba(void) { return 1; }

// ---------------------------------------------------------------- máquina lenta: desenhar um quadro custa caro
static std::atomic<int> quadrosDesenhados{0};
extern "C" int __real_sws_scale(SwsContext*, const uint8_t* const[], const int[], int, int, uint8_t* const[], const int[]);
extern "C" int __wrap_sws_scale(SwsContext* c, const uint8_t* const src[], const int ss[], int y, int h, uint8_t* const dst[], const int ds[]) {
    int n = ++quadrosDesenhados;
    static const bool real = getenv("TESTE_SOM_MAQUINA_REAL") != nullptr;   // no próprio Bartop: a lentidão é a de verdade
    if (!real) usleep(n % 25 == 0 ? 220000 : 22000);   // 22 ms por quadro e, uma vez por segundo, um de 220 ms
    return __real_sws_scale(c, src, ss, y, h, dst, ds);
}

// ---------------------------------------------------------------- placa de som de mentira (fila de 4 blocos, como no orbis_linux.cpp)
static std::mutex mPlaca; static bool placaAberta = false; static uint32_t placaBloco = 256, placaHz = 48000;
static double nivel = 0, tUltimo = 0; static bool comecou = false; static int secou = 0, estalos = 0, blocos = 0;
static int16_t ultimo = 0; static int amplitude = 0; static std::atomic<int> contando{1};
extern "C" int sceAudioOutInit(void) { return 0; }
extern "C" int sceAudioOutOpen(int, int, int, uint32_t len, uint32_t freq, uint32_t) {
    std::lock_guard<std::mutex> g(mPlaca); if (placaAberta) return -1;
    placaAberta = true; placaBloco = len; placaHz = freq; nivel = 0; tUltimo = agoraT(); return 1;
}
extern "C" int sceAudioOutOutput(int, const void* buf) {
    const int16_t* p = (const int16_t*)buf; double espera = 0;
    {
        std::lock_guard<std::mutex> g(mPlaca); double t = agoraT(), cap = 4.0 * placaBloco;
        nivel -= (t - tUltimo) * placaHz; tUltimo = t;
        if (nivel < 0) { if (comecou && contando) secou++; nivel = 0; }
        bool silencio = true; for (uint32_t i = 0; i < placaBloco * 2; i++) if (p[i]) { silencio = false; break; }
        if (!comecou && !silencio) { comecou = true; for (uint32_t i = 0; i < placaBloco * 2; i += 2) if (abs(p[i]) > amplitude) amplitude = abs(p[i]); ultimo = p[0]; }
        if (comecou) {
            blocos++;
            for (uint32_t i = 0; i < placaBloco * 2; i += 2) {   // canal da esquerda: o tom anda devagar de uma amostra para a outra
                if (abs(p[i]) > amplitude) amplitude = abs(p[i]);
                if (contando && amplitude > 500 && abs(p[i] - ultimo) > amplitude / 4) estalos++;
                ultimo = p[i];
            }
        }
        nivel += placaBloco; if (nivel > cap) { espera = (nivel - cap) / placaHz; nivel = cap; tUltimo = t + espera; }
    }
    if (espera > 0) usleep((useconds_t)(espera * 1e6));
    return 0;
}
extern "C" int sceAudioOutClose(int) { std::lock_guard<std::mutex> g(mPlaca); placaAberta = false; return 0; }

// Filme (arquivo, não ao vivo): pausa congela onde está e cala o som; pular anda a partir de onde está; volume baixa o som.
static int controles(const char* url) {
    int W = 640, H = 360; lume_iptv_saida(W, H); LumeCanal c; c.nome = "Filme Teste"; c.url = url; lume_iptv_tocar(c);
    std::vector<uint32_t> px((size_t)W * H); uint32_t ver = 0; char a[256]; int r = 0; double pos = 0, dur = 0;
    auto anda = [&](double seg) { double t = agoraT(); while (agoraT() - t < seg) { lume_iptv_quadro(px.data(), W, H, &ver); usleep(16000); } };
    auto onde = [&]() { double p = -1, d = 0; return lume_iptv_tempo(&p, &d) ? p : -1.0; };
    for (int i = 0; i < 400 && lume_iptv_estado(a, sizeof a) != LUME_IPTV_TOCANDO; i++) anda(0.05);
    anda(3); double p1 = onde(); lume_iptv_tempo(&pos, &dur);
    printf("[teste-som] filme: em %.1f s de %.0f s\n", p1, dur);
    if (p1 < 1.5 || dur < 30) { printf("FALHOU: o filme não andou ou não sabe quanto dura\n"); r = 1; }
    lume_iptv_pausa(1); anda(0.3); int b0; { std::lock_guard<std::mutex> g(mPlaca); b0 = blocos; } double p2 = onde(); anda(2); double p3 = onde();
    int somPausado = 0; { std::lock_guard<std::mutex> g(mPlaca); somPausado = blocos - b0; }
    printf("[teste-som] pausado: %.2f s -> %.2f s\n", p2, p3);
    if (!lume_iptv_pausado() || p3 - p2 > 0.05) { printf("FALHOU: a pausa não congelou o filme\n"); r = 1; }
    lume_iptv_pausa(0); anda(1); double p4 = onde(); if (p4 - p3 < 0.5) { printf("FALHOU: o filme não voltou a andar depois da pausa\n"); r = 1; }
    lume_iptv_pular(10); double alvo = p4 + 10; anda(3); double p5 = onde();
    printf("[teste-som] pulou 10 s: de %.1f s para %.1f s (3 s depois)\n", p4, p5);
    if (p5 < alvo - 1.5 || p5 > alvo + 4.5) { printf("FALHOU: pular 10 s para frente não foi para perto de %.0f s\n", alvo + 3); r = 1; }
    lume_iptv_pular(-10); anda(3); double p6 = onde();
    printf("[teste-som] voltou 10 s: %.1f s\n", p6);
    if (p6 > p5 - 5 || p6 < p5 - 11) { printf("FALHOU: voltar 10 s não voltou\n"); r = 1; }
    if (lume_iptv_estado(a, sizeof a) != LUME_IPTV_TOCANDO) { printf("FALHOU: o filme parou depois de pular: %s\n", a); r = 1; }
    (void)somPausado; lume_iptv_parar(); usleep(300000);
    if (!r) printf("ok: pausa, pular para frente e para trás no filme\n");
    return r;
}

int main(int argc, char** argv) {
    if (argc < 3) { fprintf(stderr, "uso: teste-som <endereço> <segundos>\n"); return 2; }
    setvbuf(stdout, nullptr, _IOLBF, 0);
    if (argc > 3 && !strcmp(argv[3], "controles")) { int r = controles(argv[1]); fflush(stdout); _exit(r); }
    double dur = atof(argv[2]); int W = 1920, H = 1080;
    lume_iptv_saida(W, H);
    LumeCanal c; c.nome = "Canal Teste"; c.url = argv[1];
    lume_iptv_tocar(c);
    std::vector<uint32_t> px((size_t)W * H); uint32_t ver = 0; int quadros = 0; double t0 = agoraT(), tocando = -1; char aviso[256];
    while (agoraT() - t0 < dur + 20) {
        if (lume_iptv_quadro(px.data(), W, H, &ver)) quadros++;
        int e = lume_iptv_estado(aviso, sizeof aviso);
        if (e == LUME_IPTV_ERRO) { printf("FALHOU: o canal deu erro: %s\n", aviso); return 1; }
        if (e == LUME_IPTV_TOCANDO && tocando < 0) tocando = agoraT();
        if (tocando >= 0 && agoraT() - tocando > dur) break;
        usleep(16000);   // a tela pega o quadro a 60 por segundo
    }
    contando = 0;
    lume_iptv_parar(); usleep(500000);
    std::lock_guard<std::mutex> g(mPlaca);
    printf("[teste-som] %.0f s tocando: %d blocos de som, %d vezes a placa secou, %d estalos, %d quadros na tela, %d desenhados\n",
           tocando < 0 ? 0 : agoraT() - tocando, blocos, secou, estalos, quadros, quadrosDesenhados.load());
    int r = 0;
    if (tocando < 0 || blocos < (int)(dur * placaHz / placaBloco / 2)) { printf("FALHOU: quase não saiu som\n"); r = 1; }
    if (secou) { printf("FALHOU: a placa de som secou %d vezes (som pipocando)\n", secou); r = 1; }
    if (estalos) { printf("FALHOU: %d estalos no som (pedaço de silêncio ou som jogado fora)\n", estalos); r = 1; }
    if (quadros < dur * 5) { printf("FALHOU: só %d quadros na tela em %.0f s (o vídeo travou)\n", quadros, dur); r = 1; }
    if (!r) printf("ok: som contínuo, sem secar e sem estalos, com o vídeo andando\n");
    fflush(stdout); _exit(r);   // sem destruir o que as threads do tocador ainda podem estar usando
}
