// Sons do menu: ver lume_som_menu.h.
//
// A saída fica aberta (tocando silêncio) enquanto o menu é o dono. Abrir só na hora do som custaria a abertura
// em cada som, e a TV/receiver no HDMI engole o começo do que toca logo depois de abrir: um som de 0,1 s sumiria.
// Atraso = fila do aparelho: até 4 blocos no Bartop (21 ms) + 1 bloco.
#include "lume_som_menu.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <SDL2/SDL.h>

#include <orbis/libkernel.h>
#include <orbis/AudioOut.h>
#include <orbis/UserService.h>

#define TAXA      48000
#define VOZES     8
#define FILA      16      // pedidos à espera (potência de 2)
#define MOVER_MS  70
#define VELHO_MS  100     // pedido que esperou mais que isso (saída fechada) não toca atrasado
#define VELHO_ABERTURA_MS 300   // a abertura é pedida junto com o primeiro open, que pode demorar
#define ESPERA_MS 1000    // máximo que pausar/encerrar seguram quem chamou
#define DORME_US  5000
#define ARQ_MAX   (4u * 1024 * 1024)

static const char* const NOMES[LSM_TOTAL] = {"mover", "aba", "confirmar", "voltar", "limite", "erro", "abertura"};

// ------------------------------------------------------------------ WAV
static uint32_t le16(const uint8_t* p) { return p[0] | (uint32_t)p[1] << 8; }
static uint32_t le32(const uint8_t* p) { return le16(p) | le16(p + 2) << 16; }

int lume_som_wav(const uint8_t* d, size_t n, LumeSom* s) {
    memset(s, 0, sizeof *s);
    if (!d || n < 12 || memcmp(d, "RIFF", 4) || memcmp(d + 8, "WAVE", 4)) return 0;
    uint32_t canais = 0, taxa = 0, bytes = 0; const uint8_t* pcm = nullptr;
    for (size_t p = 12; n - p >= 8;) {
        const uint8_t* c = d + p; uint32_t tam = le32(c + 4); p += 8;
        if (tam > n - p) return 0;                         // diz ter mais do que o arquivo tem
        if (!memcmp(c, "fmt ", 4)) {
            if (tam < 16 || le16(c + 8) != 1 || le16(c + 22) != 16) return 0;   // só PCM de 16 bits
            canais = le16(c + 10); taxa = le32(c + 12);
            if (canais < 1 || canais > 2 || taxa < 8000 || taxa > 192000 || le16(c + 20) != canais * 2) return 0;
        } else if (!memcmp(c, "data", 4)) { pcm = d + p; bytes = tam; break; }
        p += tam; if ((tam & 1) && p < n) p++;             // os blocos têm tamanho par
    }
    if (!pcm || !canais) return 0;
    uint32_t in = bytes / (canais * 2);
    uint64_t out = (uint64_t)in * TAXA / taxa;
    if (!out || out > TAXA * 10u) return 0;                // som de menu: até 10 s
    int16_t* o = (int16_t*)malloc((size_t)out * canais * 2); if (!o) return 0;
    for (uint32_t i = 0; i < out; i++) {                   // a 48 kHz (o normal) é cópia; senão, interpola
        uint64_t x = (uint64_t)i * taxa; uint32_t a = (uint32_t)(x / TAXA), f = (uint32_t)(x % TAXA), b = a + 1 < in ? a + 1 : a;
        for (uint32_t k = 0; k < canais; k++) {
            int va = (int16_t)le16(pcm + ((size_t)a * canais + k) * 2), vb = (int16_t)le16(pcm + ((size_t)b * canais + k) * 2);
            o[(size_t)i * canais + k] = (int16_t)(va + (int64_t)(vb - va) * f / TAXA);
        }
    }
    s->pcm = o; s->quadros = (uint32_t)out; s->canais = (int)canais;
    return 1;
}

// ------------------------------------------------------------------ mistura
float lume_som_ganho(int v, int mudo) { return mudo || v <= 0 ? 0.f : v >= 10 ? 1.f : powf(v / 10.f, 1.6f); }

int lume_som_misturar(LumeVoz* v, int nv, float g0, float g1, int16_t* saida, int quadros) {
    for (int i = 0; i < quadros; i++) {
        float l = 0, r = 0;
        for (int k = 0; k < nv; k++) {
            const LumeSom* s = v[k].som; if (!s) continue;
            const int16_t* p = s->pcm + (size_t)v[k].pos * s->canais;
            float f = v[k].some ? v[k].some / (float)LSM_FADE : 1.f;
            l += p[0] * f; r += p[s->canais - 1] * f;
            if (++v[k].pos >= s->quadros || (v[k].some && --v[k].some == 0)) v[k].som = nullptr;
        }
        float g = g0 + (g1 - g0) * (i + 1) / quadros; l *= g; r *= g;
        saida[i * 2]     = (int16_t)(l > 32767.f ? 32767.f : l < -32768.f ? -32768.f : l);
        saida[i * 2 + 1] = (int16_t)(r > 32767.f ? 32767.f : r < -32768.f ? -32768.f : r);
    }
    int vivas = 0; for (int k = 0; k < nv; k++) vivas += v[k].som != nullptr;
    return vivas;
}

// ------------------------------------------------------------------ o que as duas threads dividem (só atômicos)
#define LER(x)      __atomic_load_n(&(x), __ATOMIC_ACQUIRE)
#define GRAVAR(x,v) __atomic_store_n(&(x), (v), __ATOMIC_RELEASE)
#define PARAR 0x100
struct Pedido { int qual; uint32_t ms; };
static Pedido fila[FILA]; static uint32_t fEscrita = 0, fLeitura = 0;
static uint32_t ganhoQ16 = 0;
// Posse da saída: posse muda a cada pausar/retomar (ímpar = do jogo). A thread copia para visto só depois de
// obedecer; com visto == posse ímpar a saída está fechada e ela não abre outra até o retomar.
static uint32_t posse = 0, visto = 0;
static int sair = 0, acabou = 0;

static LumeSom sons[LSM_TOTAL];                            // prontos antes de a thread nascer; não mudam mais
static SDL_Thread* thread = nullptr; static bool perdida = false;

// ------------------------------------------------------------------ thread do som
static LumeVoz vozes[VOZES]; static int porta = -1; static float ganhoAtual = 0; static bool tocando = false;

static void pedidos(bool aberta) {
    uint32_t t = fLeitura, h = LER(fEscrita);
    for (; t != h; t++) {
        Pedido p = fila[t & (FILA - 1)]; int q = p.qual & 0xFF;
        if (p.qual & PARAR) { for (LumeVoz& v : vozes) if (v.som == &sons[q] && !v.some) v.some = LSM_FADE; continue; }
        bool velho = SDL_GetTicks() - p.ms > (q == LSM_ABERTURA ? VELHO_ABERTURA_MS : VELHO_MS);
        if (!aberta && !velho) break;                      // a saída ainda pode abrir a tempo
        if (velho) continue;
        LumeVoz* a = &vozes[0];                            // uma livre; senão, a que está mais adiantada
        for (LumeVoz& v : vozes) { if (!v.som) { a = &v; break; } if (v.pos > a->pos) a = &v; }
        a->som = &sons[q]; a->pos = 0; a->some = 0;
    }
    GRAVAR(fLeitura, t);
}
static int bloco() {
    static int16_t buf[LSM_BLOCO * 2];
    float g = LER(ganhoQ16) / 65536.f;
    tocando = lume_som_misturar(vozes, VOZES, ganhoAtual, g, buf, LSM_BLOCO) > 0; ganhoAtual = g;
    return sceAudioOutOutput(porta, buf);                  // espera o aparelho consumir: dá o ritmo
}
static void fechar(bool suave) {
    if (porta < 0) return;
    if (suave && tocando) {                                // some em 10 ms e empurra o resto da fila do aparelho: sem estalo
        for (LumeVoz& v : vozes) if (v.som && !v.some) v.some = LSM_FADE;
        for (int i = 0; i < LSM_FADE / LSM_BLOCO + 1 + 4 && bloco() >= 0; i++) {}
    }
    sceAudioOutClose(porta); porta = -1;
    memset(vozes, 0, sizeof vozes); tocando = false;
}
static int somMain(void*) {
    scePthreadSetprio(scePthreadSelf(), 288);              // a mesma do som do jogo
    uint32_t espera = 0, falhaEm = 0, inicio = 0, bons = 0, mandados = 0; bool avisou = false;
    while (!LER(sair)) {
        uint32_t p = LER(posse);
        if (p & 1) {
            if (LER(visto) != p) { fechar(true); GRAVAR(fLeitura, LER(fEscrita)); espera = 0; GRAVAR(visto, p); }
            sceKernelUsleep(DORME_US); continue;
        }
        GRAVAR(visto, p);
        int erro = 0;
        if (porta < 0) {
            pedidos(false);
            if (espera && SDL_GetTicks() - falhaEm < espera) { sceKernelUsleep(DORME_US); continue; }
            // a mesma saída do jogo (a da TV), com o usuário "sistema": ver audioStart no lume_retro.cpp
            int r = sceAudioOutOpen(ORBIS_USER_SERVICE_USER_ID_SYSTEM, ORBIS_AUDIO_OUT_PORT_TYPE_MAIN, 0, LSM_BLOCO, TAXA, ORBIS_AUDIO_OUT_PARAM_FORMAT_S16_STEREO);
            if (r > 0) { porta = r; bons = mandados = 0; inicio = SDL_GetTicks(); continue; }   // confere a posse antes de tocar
            erro = r ? r : -1;
        } else {
            pedidos(true);
            int r = bloco();
            if (r < 0) { erro = r; fechar(false); }
            else {
                if (++bons == 200) espera = 0;             // 1 s tocando: a saída está boa de novo
                // aparelho que aceita tudo sem esperar: segura pelo relógio, para não girar em falso (conta refeita a
                // cada ~1 s: a pequena diferença entre o relógio do som e o do sistema nunca chega a 100 ms)
                uint32_t passou = SDL_GetTicks() - inicio, mandou = ++mandados * LSM_BLOCO / (TAXA / 1000);
                if (passou >= mandou || mandados >= 200) { inicio += passou; mandados = 0; } else if (mandou - passou > 100) sceKernelUsleep(DORME_US);
            }
        }
        if (erro) {                                        // ocupada, sem placa, cabo tirado: tenta de novo, cada vez mais devagar
            if (!avisou) { printf("[som] menu sem som por enquanto (0x%08X)\n", (unsigned)erro); avisou = true; }
            espera = espera ? (espera < 4000 ? espera * 2 : 8000) : 250; falhaEm = SDL_GetTicks();
        }
    }
    fechar(true);
    GRAVAR(acabou, 1);
    return 0;
}

// ------------------------------------------------------------------ chamadas da interface (thread principal)
static int carregar(const char* pasta, int q) {
    char cam[512]; if ((size_t)snprintf(cam, sizeof cam, "%s/menu-%s.wav", pasta, NOMES[q]) >= sizeof cam) return 0;
    FILE* f = fopen(cam, "rb"); if (!f) return 0;
    int ok = 0; long n = fseek(f, 0, SEEK_END) == 0 ? ftell(f) : -1;
    if (n > 0 && (unsigned long)n <= ARQ_MAX && fseek(f, 0, SEEK_SET) == 0) {
        uint8_t* d = (uint8_t*)malloc((size_t)n);
        if (d && fread(d, 1, (size_t)n, f) == (size_t)n) ok = lume_som_wav(d, (size_t)n, &sons[q]);
        free(d);
    }
    fclose(f); return ok;
}
static void soltarSons() { for (LumeSom& s : sons) { free(s.pcm); memset(&s, 0, sizeof s); } }

static bool temVolume = false, moveu = false; static uint32_t moveuEm = 0;

void lume_som_volume(int v, int mudo) { temVolume = true; GRAVAR(ganhoQ16, (uint32_t)(lume_som_ganho(v, mudo) * 65536.f)); }

void lume_som_iniciar(const char* pasta) {
    if (thread || perdida || !pasta) return;
    int n = 0; char falta[128] = "";
    for (int q = 0; q < LSM_TOTAL; q++) {
        if (carregar(pasta, q)) { n++; continue; }
        size_t u = strlen(falta); snprintf(falta + u, sizeof falta - u, " %s", NOMES[q]);
    }
    if (falta[0]) printf("[som] sons do menu que não abriram:%s\n", falta);
    if (!n) return;
    if (!temVolume) lume_som_volume(4, 0);
    fEscrita = fLeitura = 0; posse = visto = 0; sair = acabou = 0; moveu = false;
    ganhoAtual = ganhoQ16 / 65536.f; porta = -1; tocando = false; memset(vozes, 0, sizeof vozes);
    sceAudioOutInit();                                     // repetir é inofensivo (o jogo também chama)
    thread = SDL_CreateThread(somMain, "lume-som-menu", nullptr);
    if (!thread) { printf("[som] menu sem som: a thread não abriu\n"); soltarSons(); }
}

static bool pedir(int qual) {
    uint32_t h = fEscrita;
    if (h - LER(fLeitura) >= FILA) return false;           // cheia: perde o som, nunca espera
    fila[h & (FILA - 1)] = {qual, SDL_GetTicks()}; GRAVAR(fEscrita, h + 1);
    return true;
}
void lume_som_tocar(int q) {
    if (!thread || q < 0 || q >= LSM_TOTAL || !sons[q].pcm || (posse & 1) || !LER(ganhoQ16)) return;
    uint32_t agora = SDL_GetTicks();
    if (q == LSM_MOVER && moveu && agora - moveuEm < MOVER_MS) return;
    if (pedir(q) && q == LSM_MOVER) { moveu = true; moveuEm = agora; }
}
void lume_som_parar(int q) { if (thread && q >= 0 && q < LSM_TOTAL && !(posse & 1)) pedir(q | PARAR); }

int lume_som_pausar(void) {
    if (!thread) return 1;
    if (!(posse & 1)) GRAVAR(posse, posse + 1);
    for (uint32_t t0 = SDL_GetTicks(); LER(visto) != posse;) {
        if (SDL_GetTicks() - t0 > ESPERA_MS) { printf("[som] o menu não soltou a saída de som a tempo\n"); return 0; }
        sceKernelUsleep(1000);
    }
    return 1;
}
void lume_som_retomar(void) { if (thread && (posse & 1)) GRAVAR(posse, posse + 1); }

void lume_som_encerrar(void) {
    if (!thread) return;
    GRAVAR(sair, 1);
    for (uint32_t t0 = SDL_GetTicks(); !LER(acabou) && SDL_GetTicks() - t0 <= ESPERA_MS;) sceKernelUsleep(1000);
    if (LER(acabou)) { SDL_WaitThread(thread, nullptr); soltarSons(); }
    else { SDL_DetachThread(thread); perdida = true; }     // presa no aparelho: não segura a saída do Lume
    thread = nullptr;
}
