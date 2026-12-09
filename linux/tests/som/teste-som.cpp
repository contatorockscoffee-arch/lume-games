// Sons do menu (ps4/SDL2/lume_som_menu.cpp) com um sceAudioOut de mentira, exclusivo e no ritmo de verdade (fila de
// 4 blocos, como o ALSA do Bartop). O áudio do jogo é o trecho real do lume_retro.cpp.
// Compilar e rodar (ASan+UBSan e depois TSan), sem SDL nem ALSA: sh linux/tests/som/teste-som.sh PASTA_TEMPORARIA
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <atomic>
#include <algorithm>
#include <vector>
#include <SDL2/SDL.h>
#include <orbis/AudioOut.h>
#include <orbis/UserService.h>
#include <orbis/libkernel.h>
#include "lume_som_menu.h"

static int falhas = 0;
#define CONFERE(c, ...) do { if (!(c)) { falhas++; printf("FALHOU (linha %d) %s: ", __LINE__, #c); printf(__VA_ARGS__); puts(""); } } while (0)

// ---------------------------------------------------------------- aparelho de mentira
static int64_t us() { struct timespec s; clock_gettime(CLOCK_MONOTONIC, &s); return s.tv_sec * 1000000LL + s.tv_nsec / 1000; }
static std::atomic<int> dono{0}, aberturas{0}, recusas{0}, saidas{0}, semPorta{0}, falhaAbrir{0}, falhaSair{0}, preso{0}, semEspera{0}, pico{0}, ultimo{0};
static std::atomic<int64_t> primeiro{0};   // quando a primeira amostra com som chega ao alto-falante
static int64_t fimFila = 0;                // só o dono mexe
static int proxima = 1;
int sceAudioOutInit(void) { return 0; }
int sceAudioOutOpen(int, int, int, uint32_t len, uint32_t hz, uint32_t) {
    if (falhaAbrir) { recusas++; return (int)0x80260001; }
    int livre = 0, h = __atomic_fetch_add(&proxima, 1, __ATOMIC_RELAXED);
    if (len != 256 || hz != 48000 || !dono.compare_exchange_strong(livre, h)) { recusas++; return (int)0x80260002; }
    usleep(8000); fimFila = 0; aberturas++; return h;
}
int sceAudioOutOutput(int h, const void* b) {
    saidas++;
    if (h != dono) { semPorta++; return (int)0x80260003; }
    while (preso) usleep(1000);
    if (falhaSair) return (int)0x80260004;
    const int16_t* p = (const int16_t*)b; int maior = 0, onde = -1;
    for (int i = 0; i < 512; i++) { if (p[i] && onde < 0) onde = i / 2; maior = std::max(maior, abs(p[i])); }
    if (maior > pico) pico = maior;
    ultimo = maior;
    if (semEspera) return 0;
    int64_t agora = us(); if (fimFila < agora) fimFila = agora;
    if (onde >= 0 && !primeiro) primeiro = fimFila + onde * 1000 / 48;
    fimFila += 5333;
    if (fimFila - agora > 4 * 5333) usleep((useconds_t)(fimFila - agora - 4 * 5333));
    return 0;
}
int sceAudioOutClose(int h) { int x = h; if (!dono.compare_exchange_strong(x, 0)) { semPorta++; return -1; } return 0; }
int sceKernelUsleep(unsigned n) { usleep(n); return 0; }
pthread_t scePthreadSelf(void) { return pthread_self(); }
int scePthreadSetprio(pthread_t, int) { return 0; }

// ---------------------------------------------------------------- o áudio do jogo, de verdade
static struct { struct { double sample_rate; } timing; } av = {{48000}};
static void setThreadPrio(const char*, int) {}
#include "audio-trecho.h"

template <class F> static bool espera(F f, int ms) { for (int64_t t0 = us(); us() - t0 < ms * 1000LL; usleep(500)) if (f()) return true; return f(); }

// ---------------------------------------------------------------- WAVs inventados
typedef std::vector<uint8_t> Bytes;
static void p16(Bytes& b, unsigned v) { b.push_back(v & 255); b.push_back(v >> 8 & 255); }
static void p32(Bytes& b, uint32_t v) { p16(b, v & 0xFFFF); p16(b, v >> 16); }
static void txt(Bytes& b, const char* s) { while (*s) b.push_back((uint8_t)*s++); }
static Bytes wav(int hz, int canais, int quadros, int valor) {
    Bytes b; uint32_t n = (uint32_t)(quadros * canais * 2);
    txt(b, "RIFF"); p32(b, 36 + n); txt(b, "WAVEfmt "); p32(b, 16); p16(b, 1); p16(b, canais); p32(b, hz); p32(b, hz * canais * 2); p16(b, canais * 2); p16(b, 16);
    txt(b, "data"); p32(b, n); for (int i = 0; i < quadros; i++) for (int c = 0; c < canais; c++) p16(b, (uint16_t)(int16_t)(c ? -valor : valor));
    return b;
}
static void grava(const char* pasta, const char* nome, const Bytes& b) {
    char c[600]; snprintf(c, sizeof c, "%s/menu-%s.wav", pasta, nome);
    FILE* f = fopen(c, "wb"); if (f) { fwrite(b.data(), 1, b.size(), f); fclose(f); }
}
static int le(const Bytes& b, LumeSom* s) {   // cópia do tamanho exato: o ASan pega qualquer leitura a mais
    uint8_t* d = (uint8_t*)malloc(b.size() ? b.size() : 1); if (b.size()) memcpy(d, b.data(), b.size());
    int r = lume_som_wav(d, b.size(), s); free(d); return r;
}

static void testeWav() {
    LumeSom s; Bytes bom = wav(48000, 1, 100, 1000);
    CONFERE(le(bom, &s) && s.quadros == 100 && s.canais == 1 && s.pcm[99] == 1000, "mono 48 kHz"); free(s.pcm);
    CONFERE(le(wav(24000, 2, 100, 500), &s) && s.quadros == 200 && s.canais == 2 && s.pcm[398] == 500 && s.pcm[399] == -500, "24 kHz estéreo vira 48 kHz"); free(s.pcm);
    CONFERE(le(wav(44100, 1, 441, 7), &s) && s.quadros == 480, "44,1 kHz"); free(s.pcm);
    for (size_t n = 0; n < bom.size(); n++) { Bytes c(bom.begin(), bom.begin() + n); int r = le(c, &s); CONFERE(!r && !s.pcm, "cortado em %zu", n); free(s.pcm); }
    auto com = [&](size_t onde, uint32_t v, int bytes) { Bytes c = bom; for (int i = 0; i < bytes; i++) c[onde + i] = (uint8_t)(v >> (8 * i)); int r = le(c, &s); free(s.pcm); return r; };
    CONFERE(!com(16, 0xFFFFFFFF, 4) && !com(40, 0xFFFFFFFF, 4) && !com(40, 0x7FFFFFFF, 4) && !com(16, 0, 4), "tamanhos absurdos");
    CONFERE(!com(22, 0, 2) && !com(22, 9, 2) && !com(24, 0, 4) && !com(24, 0xFFFFFFFF, 4) && !com(34, 8, 2) && !com(20, 3, 2) && !com(32, 0, 2), "formato que não serve");
    CONFERE(!com(40, 0, 4), "sem amostras");
    srand(1); for (int i = 0; i < 20000; i++) { Bytes c = bom; for (int k = 0; k < 4; k++) c[rand() % 48] = (uint8_t)rand(); le(c, &s); free(s.pcm); }
    puts("wav=ok");
}
static void testeMistura() {
    CONFERE(lume_som_ganho(0, 0) == 0 && lume_som_ganho(10, 0) == 1 && lume_som_ganho(10, 1) == 0 && lume_som_ganho(-3, 0) == 0 && lume_som_ganho(99, 0) == 1, "pontas");
    CONFERE(fabsf(lume_som_ganho(4, 0) - 0.2308f) < 0.001f && fabsf(lume_som_ganho(5, 0) - 0.3299f) < 0.001f, "curva");
    int16_t a[600], b[600], o[512]; for (int i = 0; i < 600; i++) { a[i] = 30000; b[i] = -30000; }
    LumeSom sa = {a, 600, 1}, sb = {b, 600, 1}, curto = {a, 10, 1};
    LumeVoz v[3] = {{&sa, 0, 0}, {&sa, 0, 0}, {nullptr, 0, 0}};
    CONFERE(lume_som_misturar(v, 3, 1, 1, o, 256) == 2 && o[0] == 32767 && o[511] == 32767, "corta em cima, não dá a volta: %d", o[0]);
    v[0] = {&sb, 0, 0}; v[1] = {&sb, 0, 0}; lume_som_misturar(v, 3, 1, 1, o, 256); CONFERE(o[0] == -32768, "corta embaixo: %d", o[0]);
    v[0] = {&curto, 0, 0}; v[1] = {nullptr, 0, 0}; CONFERE(lume_som_misturar(v, 3, 1, 1, o, 256) == 0 && o[18] == 30000 && o[20] == 0 && !v[0].som, "acaba e libera a voz");
    v[0] = {&sa, 0, LSM_FADE}; lume_som_misturar(v, 3, 1, 1, o, 256); CONFERE(o[0] == 30000 && o[510] < 15000 && o[510] > 0, "some aos poucos: %d", o[510]);
    CONFERE(lume_som_misturar(v, 3, 1, 1, o, 256) == 0 && o[511] == 0, "sumiu em 10 ms");
    v[0] = {&sa, 0, 0}; lume_som_misturar(v, 3, 0, 1, o, 256); CONFERE(o[0] < 200 && o[510] == 30000, "volume muda sem degrau");
    puts("mistura=ok");
}

// Pede o som e devolve quantos ms ele levou até o alto-falante (-1 = não saiu)
static double atraso(int q) {
    espera([] { return ultimo == 0; }, 1000); usleep(30000);
    primeiro = 0; int64_t t0 = us(); lume_som_tocar(q); double chamada = (us() - t0) / 1000.0;
    CONFERE(chamada < 20, "tocar segurou quem chamou: %.1f ms", chamada);
    return espera([] { return primeiro != 0; }, 300) ? (primeiro - t0) / 1000.0 : -1;
}
static bool sai(int q) { for (int i = 0; i < 3; i++) if (atraso(q) >= 0) return true; return false; }   // 3 tentativas: máquina do CI ocupada

static void testeTocar(const char* pasta) {
    lume_som_tocar(LSM_MOVER); lume_som_parar(LSM_MOVER); lume_som_retomar(); CONFERE(lume_som_pausar() == 1, "antes de iniciar não faz nada"); lume_som_encerrar();
    lume_som_iniciar("/nao/existe"); usleep(30000); CONFERE(aberturas == 0, "sem arquivos não abre a saída");
    lume_som_iniciar(pasta); lume_som_volume(10, 0);
    CONFERE(espera([] { return saidas > 4; }, 1000), "abriu");
    std::vector<double> ms; for (int i = 0; i < 15; i++) ms.push_back(atraso(i % 2 ? LSM_CONFIRMAR : LSM_VOLTAR));
    std::sort(ms.begin(), ms.end()); CONFERE(ms[0] >= 0 && ms[7] <= 50, "atraso %.1f ms", ms[7]);
    fprintf(stderr, "atraso do pedido ao alto-falante: menor %.1f, do meio %.1f, maior %.1f ms\n", ms[0], ms[7], ms[14]);
    lume_som_volume(10, 1); CONFERE(atraso(LSM_CONFIRMAR) < 0, "mudo toca");
    lume_som_volume(0, 0);  CONFERE(atraso(LSM_CONFIRMAR) < 0, "volume 0 toca");
    lume_som_volume(5, 0); usleep(40000); pico = 0; CONFERE(sai(LSM_CONFIRMAR) && espera([] { return pico == 3298 || pico == 3299; }, 200), "volume 5: pico %d", pico.load());
    lume_som_volume(10, 0);
    // a abertura (1 s no teste) para quando a pessoa pula
    CONFERE(sai(LSM_ABERTURA), "abertura"); lume_som_parar(LSM_ABERTURA); CONFERE(espera([] { return ultimo == 0; }, 300), "a abertura não parou");
    for (int i = 0; i < 500; i++) lume_som_tocar(i % LSM_TOTAL + (i % 50 ? 0 : 1000));   // fila cheia e número errado
    lume_som_parar(LSM_ABERTURA); usleep(50000); lume_som_parar(LSM_ABERTURA);
    puts("tocar=ok");
}
// Segurando o direcional: só mover soa, com 2 ms de duração; cada bloco com som depois de um mudo é um toque
static void testeLimite() {
    espera([] { return ultimo == 0; }, 1500); usleep(100000);
    int toques = 0, antes = 0, n = saidas; int64_t t0 = us();
    while (us() - t0 < 700000) { lume_som_tocar(LSM_MOVER); usleep(500); if (saidas != n) { n = saidas; int u = ultimo; if (u && !antes) toques++; antes = u; } }
    CONFERE(toques >= 4 && toques <= 11, "toques em 700 ms: %d", toques);
    puts("limite=ok");
}
static void testePosse() {
    for (int i = 0; i < 12; i++) {
        lume_som_tocar(LSM_ABERTURA); if (i & 1) usleep(15000);
        int64_t t0 = us(); CONFERE(lume_som_pausar() == 1, "não soltou"); double ms = (us() - t0) / 1000.0;
        CONFERE(dono == 0, "saída ainda aberta"); CONFERE(ms < 500, "demorou %.0f ms", ms);
        int n = saidas, a = aberturas; lume_som_tocar(LSM_CONFIRMAR); usleep(20000);
        CONFERE(saidas == n && aberturas == a && dono == 0, "usou a saída durante o jogo");
        CONFERE(lume_som_pausar() == 1, "pausar repetido"); lume_som_retomar(); lume_som_retomar();
    }
    CONFERE(sai(LSM_CONFIRMAR), "não voltou a tocar");
    // o jogo de verdade: abrir, menu de pausa com sons, voltar, fechar
    recusas = semPorta = 0;
    for (int i = 0; i < 6; i++) {
        lume_som_tocar(LSM_CONFIRMAR);
        CONFERE(audioStart(), "jogo sem som"); int doJogo = dono; CONFERE(doJogo == audioPort, "o jogo não é o dono");
        usleep(40000); lume_som_tocar(LSM_MOVER); CONFERE(dono == doJogo, "o menu tomou a saída");
        audioStop(); CONFERE(sai(LSM_CONFIRMAR), "menu de pausa sem som");
        if (i == 5) audioStop();   // sair pelo menu chama de novo no fim do jogo
    }
    CONFERE(recusas == 0 && semPorta == 0, "disputa: %d recusas, %d usos sem porta", recusas.load(), semPorta.load());
    // o jogo não conseguiu abrir: no fim dele, o menu volta a tocar
    lume_som_pausar(); falhaAbrir = 1; CONFERE(!audioStart(), "devia falhar"); falhaAbrir = 0; audioStop(); CONFERE(sai(LSM_CONFIRMAR), "menu mudo depois do erro do jogo");
    puts("posse=ok");
}
static void testeFalhas() {
    // cabo tirado no meio: fecha, tenta cada vez mais devagar e volta sozinho
    falhaAbrir = 1; recusas = 0; falhaSair = 1; CONFERE(espera([] { return dono == 0; }, 500), "não fechou a saída com erro");
    int n = saidas; usleep(1300000); CONFERE(recusas >= 1 && recusas <= 4 && saidas == n, "tentativas em 1,3 s: %d", recusas.load());
    for (int i = 0; i < 100; i++) lume_som_tocar(LSM_CONFIRMAR);
    int64_t t0 = us(); CONFERE(lume_som_pausar() == 1 && us() - t0 < 300000, "pausar sem aparelho"); lume_som_retomar();
    falhaSair = 0; usleep(200000); primeiro = 0; falhaAbrir = 0;
    CONFERE(espera([] { return dono != 0; }, 3000), "não voltou"); usleep(50000); CONFERE(primeiro == 0, "tocou um som velho"); CONFERE(sai(LSM_CONFIRMAR), "voltou mudo");
    // abre mas a saída falha sempre: também não gira em falso
    int a = aberturas; falhaSair = 1; usleep(1300000); CONFERE(aberturas - a <= 4, "reabriu %d vezes", aberturas - a); falhaSair = 0;
    CONFERE(espera([] { return dono != 0 && ultimo == 0; }, 5000) && sai(LSM_CONFIRMAR), "voltou mudo (2)");
    // aparelho que não espera
    semEspera = 1; n = saidas; usleep(1000000); CONFERE(saidas - n < 400, "girou em falso: %d blocos em 1 s", saidas - n); semEspera = 0;
    puts("falhas=ok");
}
static void testeFim(const char* pasta) {
    lume_som_encerrar(); CONFERE(dono == 0, "encerrar deixou a saída aberta"); int n = saidas; lume_som_tocar(LSM_MOVER); lume_som_encerrar(); usleep(20000); CONFERE(saidas == n, "tocou depois de encerrar");
    lume_som_iniciar(pasta); CONFERE(sai(LSM_CONFIRMAR), "iniciar de novo");
    // aparelho travado: pausar e encerrar voltam mesmo assim, e o jogo não divide a saída com o menu
    preso = 1; usleep(30000); int64_t t0 = us(); CONFERE(lume_som_pausar() == 0, "soltou?"); CONFERE(us() - t0 < 2000000, "pausar travou");
    t0 = us(); lume_som_encerrar(); CONFERE(us() - t0 < 2000000, "encerrar travou");
    preso = 0; CONFERE(espera([] { return dono == 0; }, 1000), "a thread presa não saiu");
    usleep(50000); puts("fim=ok");
}

int main(int argc, char** argv) {
    if (argc < 3) return 2;
    setvbuf(stdout, nullptr, _IOLBF, 0);
    static const char* const N[LSM_TOTAL] = {"mover", "aba", "confirmar", "voltar", "limite", "erro", "abertura"};
    for (int i = 0; i < LSM_TOTAL; i++) {   // os de verdade, que vão no pacote
        char c[600]; snprintf(c, sizeof c, "%s/menu-%s.wav", argv[1], N[i]);
        Bytes b(400000); FILE* f = fopen(c, "rb"); b.resize(f ? fread(b.data(), 1, b.size(), f) : 0); if (f) fclose(f);
        LumeSom s; CONFERE(le(b, &s) && s.quadros >= 4800, "%s", c); free(s.pcm);
        grava(argv[2], N[i], wav(48000, 1 + i % 2, i == LSM_MOVER ? 96 : i == LSM_ABERTURA ? 48000 : 1440, 10000));
    }
    testeWav(); testeMistura(); testeTocar(argv[2]); testeLimite(); testePosse(); testeFalhas(); testeFim(argv[2]);
    puts(falhas ? "FALHOU" : "tudo=ok");
    return falhas != 0;
}
