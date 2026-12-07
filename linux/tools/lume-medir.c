// lume-medir: mede quantos quadros por segundo um emulador (core libretro) consegue rodar neste PC, sem tela
// e sem som (só a emulação). 100% = roda na velocidade certa do console; abaixo disso o jogo fica lento.
// Também mostra as temperaturas (hwmon) antes e depois.
//
// Uso: lume-medir CORE.prx ROM|- [segundos]     ("-" = core que roda sem jogo, ex.: Mr.Boom)
// Ex.:  lume-medir /app0/sce_module/lume_snes9x2010.prx /data/testes/snes/240p.sfc 20
// Vários jogadores: LUME_JOGADORES=core:pasta:modo liga o adaptador com o jogo aberto, como no menu "Jogadores"
// (lume_jogadores.h), e mostra quais controles o emulador leu. Ex.: LUME_JOGADORES=snes9x2010:snes:1
// Emulador que usa a placa de vídeo (N64, PS2): mede com a leitura da imagem de volta, como no Lume.
// LUME_FOTO=arquivo.ppm guarda a última imagem desses emuladores. LUME_SUJA=1 entrega rosa a memória nova da
// placa (na de verdade vêm restos de outras imagens): o que o emulador não limpar nem desenhar aparece na foto.
#include <dirent.h>
#include <dlfcn.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "libretro.h"
#include "../app/compat/lume_linux_gl.h"
#include "lume_jogadores.h"
#include "lume_perf.h"

static long long quadros, quadrosComImagem, amostras;
static unsigned largura, altura;
static unsigned long long frameAtual;

static const uint32_t* foto; static unsigned fotoW, fotoH;
static void video(const void* data, unsigned w, unsigned h, size_t pitch) { quadros++;
    if (data == RETRO_HW_FRAME_BUFFER_VALID) { data = lume_gl_ler(&w, &h, &pitch); if (data) { foto = (const uint32_t*)data; fotoW = w; fotoH = h; } }
    if (data) { quadrosComImagem++; largura = w; altura = h; } }
static void audio1(int16_t l, int16_t r) { (void)l; (void)r; amostras++; }
static size_t audioLote(const int16_t* d, size_t n) { (void)d; amostras += (long long)n; return n; }
static void inputPoll(void) {}
// Aperta Start de vez em quando (passa da tela de título em muitos jogos) e segura "direita" depois.
static unsigned lidos;   // controles que o emulador leu (bit 0 = jogador 1)
static int jogTipo, jogModo; static bool jogMudou;
static int16_t inputState(unsigned porta, unsigned dev, unsigned idx, unsigned id) { (void)idx;
    unsigned quem = lume_jog_controle(jogTipo, jogModo, porta); if (quem < 32) lidos |= 1u << quem;
    if (porta != 0 || dev != RETRO_DEVICE_JOYPAD) return 0;
    unsigned long long f = frameAtual % 600;
    if (id == RETRO_DEVICE_ID_JOYPAD_START && f >= 100 && f < 106) return 1;
    if (id == RETRO_DEVICE_ID_JOYPAD_A && f >= 300 && f < 306) return 1;
    if (id == RETRO_DEVICE_ID_JOYPAD_RIGHT && f >= 400) return 1;
    return 0;
}
static void logCb(enum retro_log_level nivel, const char* fmt, ...) {
    if (nivel < RETRO_LOG_WARN) return;
    va_list a; va_start(a, fmt); fprintf(stderr, "[core] "); vfprintf(stderr, fmt, a); va_end(a);
}
// Opções do core: como no Lume sem escolha salva, vale a primeira de cada uma ("Descrição; padrão|outra|...").
// Sem isto alguns cores leem opção vazia e caem (Amstrad CPC, Commodore 64).
static char opcChave[256][96], opcValor[256][96];
static int nOpc;
static void guardaOpcoes(const struct retro_variable* v) {
    nOpc = 0;
    for (; v && v->key && nOpc < 256; v++) {
        const char* s = v->value ? strchr(v->value, ';') : NULL;
        if (!s) continue;
        s++; while (*s == ' ') s++;
        int k = 0; while (s[k] && s[k] != '|' && k < 95) { opcValor[nOpc][k] = s[k]; k++; }
        opcValor[nOpc][k] = 0;
        snprintf(opcChave[nOpc], sizeof opcChave[nOpc], "%s", v->key); nOpc++;
    }
}
static retro_time_t usec(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (retro_time_t)t.tv_sec * 1000000 + t.tv_nsec / 1000; }
// LUME_SUJA: imagem criada pelo emulador sem conteúdo começa rosa
static void sujaTexImage2D(unsigned alvo, int nivel, int interno, int w, int h, int borda, unsigned fmt, unsigned tipo, const void* d) {
    uint8_t* rosa = !d && fmt == LGL_GL_RGBA && tipo == LGL_GL_UNSIGNED_BYTE && w > 0 && h > 0 ? (uint8_t*)malloc((size_t)w * h * 4) : NULL;
    for (size_t i = 0; rosa && i < (size_t)w * h * 4; i++) rosa[i] = i % 4 == 1 ? 0 : 255;
    lgl.texImage2D(alvo, nivel, interno, w, h, borda, fmt, tipo, rosa ? rosa : d);
    free(rosa);
}
static retro_proc_address_t RETRO_CALLCONV sujaProc(const char* nome) { return !strcmp(nome, "glTexImage2D") ? (retro_proc_address_t)sujaTexImage2D : lume_gl_proc_core(nome); }
static bool env(unsigned cmd, void* data) {
    switch (cmd) {
        case RETRO_ENVIRONMENT_SET_VARIABLES: guardaOpcoes((const struct retro_variable*)data); return true;
        case RETRO_ENVIRONMENT_GET_VARIABLE: {
            struct retro_variable* v = (struct retro_variable*)data; v->value = NULL;
            if (v->key && (v->value = lume_jog_opcao(jogTipo, jogModo, v->key))) return true;
            for (int i = 0; i < nOpc; i++) if (!strcmp(opcChave[i], v->key)) { v->value = opcValor[i]; return true; }
            return false;
        }
        case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY: *(const char**)data = "/data/lume/bios"; return true;
        case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY: *(const char**)data = "/tmp"; return true;
        case RETRO_ENVIRONMENT_GET_CORE_ASSETS_DIRECTORY: *(const char**)data = "/tmp"; return true;
        case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: return true;
        case RETRO_ENVIRONMENT_GET_PERF_INTERFACE: return lume_perf_preencher((struct retro_perf_callback*)data, usec);
        case RETRO_ENVIRONMENT_GET_LOG_INTERFACE: ((struct retro_log_callback*)data)->log = logCb; return true;
        case RETRO_ENVIRONMENT_GET_CAN_DUPE: *(bool*)data = true; return true;
        case RETRO_ENVIRONMENT_SET_SUPPORT_NO_GAME: return true;
        case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE: *(bool*)data = jogMudou; jogMudou = false; return true;
        case RETRO_ENVIRONMENT_SET_HW_RENDER:
            if (!lume_gl_aceitar((struct retro_hw_render_callback*)data)) return false;
            if (getenv("LUME_SUJA")) ((struct retro_hw_render_callback*)data)->get_proc_address = sujaProc;
            return true;
        default: return false;
    }
}

static void temperaturas(const char* quando) {
    DIR* d = opendir("/sys/class/hwmon"); if (!d) return;
    printf("temperatura %s:", quando);
    struct dirent* e;
    while ((e = readdir(d))) {
        if (e->d_name[0] == '.') continue;
        char p[300], nome[64] = "?"; snprintf(p, sizeof p, "/sys/class/hwmon/%s/name", e->d_name);
        FILE* f = fopen(p, "r"); if (f) { if (fscanf(f, "%63s", nome) != 1) strcpy(nome, "?"); fclose(f); }
        for (int i = 1; i <= 8; i++) {
            snprintf(p, sizeof p, "/sys/class/hwmon/%s/temp%d_input", e->d_name, i);
            f = fopen(p, "r"); if (!f) continue;
            long t = 0; if (fscanf(f, "%ld", &t) == 1) printf(" %s%d=%ldC", nome, i, t / 1000); fclose(f);
        }
    }
    closedir(d); printf("\n");
}
static double agora(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }

#define PEGA(nome) nome##_t nome = (nome##_t)dlsym(h, #nome); if (!nome) { printf("ERRO: o core não tem %s\n", #nome); return 2; }
typedef void (*retro_init_t)(void); typedef void (*retro_deinit_t)(void); typedef void (*retro_run_t)(void);
typedef void (*retro_set_environment_t)(retro_environment_t); typedef void (*retro_set_video_refresh_t)(retro_video_refresh_t);
typedef void (*retro_set_audio_sample_t)(retro_audio_sample_t); typedef void (*retro_set_audio_sample_batch_t)(retro_audio_sample_batch_t);
typedef void (*retro_set_input_poll_t)(retro_input_poll_t); typedef void (*retro_set_input_state_t)(retro_input_state_t);
typedef bool (*retro_load_game_t)(const struct retro_game_info*); typedef void (*retro_unload_game_t)(void);
typedef void (*retro_set_controller_port_device_t)(unsigned, unsigned);
typedef void (*retro_get_system_info_t)(struct retro_system_info*); typedef void (*retro_get_system_av_info_t)(struct retro_system_av_info*);

int main(int argc, char** argv) {
    if (argc < 3) { printf("uso: lume-medir CORE.prx ROM|- [segundos]\n"); return 2; }
    double seg = argc > 3 ? atof(argv[3]) : 20; if (seg <= 0) seg = 20;
    void* h = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);
    if (!h) { printf("ERRO: não abriu o core: %s\n", dlerror()); return 2; }
    PEGA(retro_init) PEGA(retro_deinit) PEGA(retro_run) PEGA(retro_set_environment) PEGA(retro_set_video_refresh)
    PEGA(retro_set_audio_sample) PEGA(retro_set_audio_sample_batch) PEGA(retro_set_input_poll) PEGA(retro_set_input_state)
    PEGA(retro_load_game) PEGA(retro_unload_game) PEGA(retro_get_system_info) PEGA(retro_get_system_av_info)
    PEGA(retro_set_controller_port_device)

    struct retro_system_info si; memset(&si, 0, sizeof si); retro_get_system_info(&si);
    printf("core: %s %s\n", si.library_name ? si.library_name : "?", si.library_version ? si.library_version : "");
    retro_set_environment(env); retro_set_video_refresh(video); retro_set_audio_sample(audio1);
    retro_set_audio_sample_batch(audioLote); retro_set_input_poll(inputPoll); retro_set_input_state(inputState);
    retro_init();

    struct retro_game_info gi; memset(&gi, 0, sizeof gi);
    void* buf = NULL;
    if (strcmp(argv[2], "-") != 0) {
        gi.path = argv[2];
        if (!si.need_fullpath) {
            FILE* f = fopen(argv[2], "rb"); if (!f) { printf("ERRO: não abriu %s\n", argv[2]); return 2; }
            fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
            buf = malloc(n > 0 ? n : 1); if (fread(buf, 1, n, f) != (size_t)n) { printf("ERRO: leitura\n"); return 2; }
            fclose(f); gi.data = buf; gi.size = (size_t)n;
        }
    }
    if (!retro_load_game(strcmp(argv[2], "-") ? &gi : NULL)) { printf("ERRO: o core não carregou o jogo\n"); return 3; }
    struct retro_system_av_info av; memset(&av, 0, sizeof av); retro_get_system_av_info(&av);
    double alvo = av.timing.fps > 0 ? av.timing.fps : 60;
    printf("jogo: %s  (console a %.2f quadros/s, imagem %ux%u)\n", argv[2], alvo, av.geometry.base_width, av.geometry.base_height);
    if (!lume_gl_thread_inicio(av.geometry.max_width, av.geometry.max_height)) { printf("ERRO: placa de vídeo: %s\n", lume_gl_erro()); return 4; }
    temperaturas("antes");
    char jc[32] = "", jp[32] = ""; int jm = 0; const char* je = getenv("LUME_JOGADORES");
    if (je && sscanf(je, "%31[^:]:%31[^:]:%d", jc, jp, &jm) == 3) {
        jogTipo = lume_jog_tipo(jc, jp);
        for (int p = 0; p < lume_jog_portas(jc); p++) retro_set_controller_port_device(p, RETRO_DEVICE_JOYPAD);
        for (int i = 0; i < 30; i++) { frameAtual++; retro_run(); }
        jogModo = jm; jogMudou = true;
        for (int p = 0; p < lume_jog_portas(jc); p++) retro_set_controller_port_device(p, lume_jog_aparelho(jogTipo, jogModo, p, 1));
        for (int i = 0; i < 2; i++) { frameAtual++; retro_run(); }
        lidos = 0;
    }

    for (int i = 0; i < 60; i++) { frameAtual++; retro_run(); }   // aquecimento (fora da conta)
    quadros = quadrosComImagem = amostras = 0;
    double t0 = agora(), t; long long rodados = 0; double pior = 0, tq = t0;
    while ((t = agora()) - t0 < seg) {
        frameAtual++; retro_run(); rodados++;
        double t2 = agora(); if (t2 - tq > pior) pior = t2 - tq; tq = t2;
    }
    double dur = agora() - t0, fps = rodados / dur;
    printf("resultado: %.1f quadros/s = %.0f%% da velocidade do console  (pior quadro %.1f ms; limite %.1f ms)\n",
           fps, 100.0 * fps / alvo, pior * 1000, 1000.0 / alvo);
    printf("imagem: %lld de %lld quadros com imagem, ultima %ux%u; som: %.0f amostras/s\n",
           quadrosComImagem, quadros, largura, altura, amostras / dur);
    printf("veredito: %s\n", fps >= alvo * 0.98 ? "RODA LISO" : fps >= alvo * 0.85 ? "QUASE (pequenas travadas)" : "LENTO");
    if (je) { char b[80]; lume_jog_nome(jogTipo, jogModo, b, sizeof b); printf("jogadores: %s; controles lidos:", b); for (int p = 0; p < 32; p++) if (lidos >> p & 1) printf(" %d", p + 1); printf("\n"); }
    temperaturas("depois");
    const char* arq = getenv("LUME_FOTO"); FILE* ff = arq && foto ? fopen(arq, "wb") : NULL;
    if (ff) {
        fprintf(ff, "P6\n%u %u\n255\n", fotoW, fotoH);
        for (size_t i = 0; i < (size_t)fotoW * fotoH; i++) { fputc(foto[i] >> 16 & 255, ff); fputc(foto[i] >> 8 & 255, ff); fputc(foto[i] & 255, ff); }
        fclose(ff);
    }
    fflush(stdout);
    lume_gl_antes_de_fechar(); retro_unload_game(); lume_gl_liberar(); retro_deinit(); free(buf);
    return 0;
}
