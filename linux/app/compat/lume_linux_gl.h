// Lume no Linux: a placa de vídeo (OpenGL ES) para os emuladores que desenham com ela (Nintendo 64...).
//
// O emulador pede a placa com RETRO_ENVIRONMENT_SET_HW_RENDER. O Lume cria um contexto OpenGL ES "por trás"
// (EGL sem janela: Mesa surfaceless, ou GBM no /dev/dri/renderD128), o emulador desenha numa área invisível
// (FBO) e, a cada quadro, a imagem pronta é lida de volta (glReadPixels) e segue o mesmo caminho dos outros
// emuladores (escala, menu, foto). A tela do Lume (SDL/KMSDRM) não muda nada.
//
// libEGL e libGLESv2 são abertas na hora (dlopen): sem elas o Lume abre normalmente e só o emulador que
// precisa da placa avisa que não deu.
#pragma once
#include <dlfcn.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "libretro.h"

typedef void* LglPtr;
typedef int32_t LglInt;
typedef unsigned LglBool;

#define LGL_EGL_NONE 0x3038
#define LGL_EGL_SURFACE_TYPE 0x3033
#define LGL_EGL_RENDERABLE_TYPE 0x3040
#define LGL_EGL_RED_SIZE 0x3024
#define LGL_EGL_GREEN_SIZE 0x3023
#define LGL_EGL_BLUE_SIZE 0x3022
#define LGL_EGL_OPENGL_ES2_BIT 0x0004
#define LGL_EGL_OPENGL_ES3_BIT 0x0040
#define LGL_EGL_OPENGL_ES_API 0x30A0
#define LGL_EGL_CONTEXT_MAJOR 0x3098
#define LGL_EGL_DRAW 0x3059
#define LGL_EGL_READ 0x305A
#define LGL_EGL_CONTEXT_MINOR 0x30FB
#define LGL_EGL_PLATFORM_GBM 0x31D7
#define LGL_EGL_PLATFORM_SURFACELESS 0x31DD

#define LGL_GL_FRAMEBUFFER 0x8D40
#define LGL_GL_RENDERBUFFER 0x8D41
#define LGL_GL_COLOR_ATTACHMENT0 0x8CE0
#define LGL_GL_DEPTH_ATTACHMENT 0x8D00
#define LGL_GL_STENCIL_ATTACHMENT 0x8D20
#define LGL_GL_DEPTH24_STENCIL8 0x88F0
#define LGL_GL_FRAMEBUFFER_COMPLETE 0x8CD5
#define LGL_GL_TEXTURE_2D 0x0DE1
#define LGL_GL_RGBA 0x1908
#define LGL_GL_UNSIGNED_BYTE 0x1401
#define LGL_GL_TEXTURE_MIN_FILTER 0x2801
#define LGL_GL_TEXTURE_MAG_FILTER 0x2800
#define LGL_GL_NEAREST 0x2600
#define LGL_GL_PACK_ALIGNMENT 0x0D05
#define LGL_GL_RENDERER 0x1F01
#define LGL_GL_COLOR_BUFFER_BIT 0x4000

struct LumeGl {
    void *libEgl, *libGles, *libGbm;
    // EGL
    void* (*getProcAddress)(const char*);
    LglPtr (*getPlatformDisplay)(unsigned, void*, const LglInt*);
    LglBool (*initialize)(LglPtr, LglInt*, LglInt*);
    LglBool (*bindApi)(unsigned);
    LglBool (*chooseConfig)(LglPtr, const LglInt*, LglPtr*, LglInt, LglInt*);
    LglPtr (*createContext)(LglPtr, LglPtr, LglPtr, const LglInt*);
    LglBool (*makeCurrent)(LglPtr, LglPtr, LglPtr, LglPtr);
    LglBool (*destroyContext)(LglPtr, LglPtr);
    LglPtr (*getCurrentContext)(void); LglPtr (*getCurrentDisplay)(void); LglPtr (*getCurrentSurface)(LglInt);
    LglInt (*getError)(void);
    // GLES (as poucas funções que o próprio Lume usa)
    void (*genFramebuffers)(int, unsigned*); void (*bindFramebuffer)(unsigned, unsigned); void (*deleteFramebuffers)(int, const unsigned*);
    void (*framebufferTexture2D)(unsigned, unsigned, unsigned, unsigned, int);
    void (*framebufferRenderbuffer)(unsigned, unsigned, unsigned, unsigned);
    unsigned (*checkFramebufferStatus)(unsigned);
    void (*genRenderbuffers)(int, unsigned*); void (*bindRenderbuffer)(unsigned, unsigned); void (*deleteRenderbuffers)(int, const unsigned*);
    void (*renderbufferStorage)(unsigned, unsigned, int, int);
    void (*genTextures)(int, unsigned*); void (*bindTexture)(unsigned, unsigned); void (*deleteTextures)(int, const unsigned*);
    void (*texImage2D)(unsigned, int, int, int, int, int, unsigned, unsigned, const void*);
    void (*texParameteri)(unsigned, unsigned, int);
    void (*readPixels)(int, int, int, int, unsigned, unsigned, void*);
    void (*pixelStorei)(unsigned, int);
    void (*finish)(void); void (*clearColor)(float, float, float, float); void (*clear)(unsigned);
    const unsigned char* (*getString)(unsigned);

    LglPtr dpy, ctx; void* gbm; int gbmFd;
    LglPtr telaDpy, telaCtx, telaDraw, telaRead;   // o contexto da tela do Lume (SDL), ver lume_gl_guarda_tela
    unsigned fbo, tex, rb; unsigned fboW, fboH;
    int ativo, resetFeito, libsOk;
    struct retro_hw_render_callback cb;
    uint8_t* tmp; uint32_t* saida; size_t cap;
    char erro[160];
};
static struct LumeGl lgl = {0};

static void* lume_gl_sym(void* lib, const char* nome) { return lib ? dlsym(lib, nome) : NULL; }

// Endereço de qualquer função do OpenGL ES ou do EGL (para o emulador e para o próprio Lume).
static void* lume_gl_proc(const char* nome) {
    void* p = lume_gl_sym(lgl.libGles, nome);
    if (!p) p = lume_gl_sym(lgl.libEgl, nome);
    if (!p && lgl.getProcAddress) p = lgl.getProcAddress(nome);
    return p;
}
static retro_proc_address_t RETRO_CALLCONV lume_gl_proc_core(const char* sym) { return (retro_proc_address_t)lume_gl_proc(sym); }
static uintptr_t RETRO_CALLCONV lume_gl_fbo_atual(void) { return lgl.fbo; }

static int lume_gl_libs(void) {
    if (lgl.libsOk) return 1;
    if (!lgl.libEgl) lgl.libEgl = dlopen("libEGL.so.1", RTLD_NOW | RTLD_GLOBAL);
    if (!lgl.libEgl) lgl.libEgl = dlopen("libEGL.so", RTLD_NOW | RTLD_GLOBAL);
    if (!lgl.libGles) lgl.libGles = dlopen("libGLESv2.so.2", RTLD_NOW | RTLD_GLOBAL);
    if (!lgl.libGles) lgl.libGles = dlopen("libGLESv2.so", RTLD_NOW | RTLD_GLOBAL);
    if (!lgl.libEgl || !lgl.libGles) { snprintf(lgl.erro, sizeof lgl.erro, "faltam as bibliotecas da placa de vídeo (libEGL/libGLESv2)"); return 0; }
#define LGL_EGL(campo, nome) *(void**)&lgl.campo = lume_gl_sym(lgl.libEgl, nome)
    LGL_EGL(getProcAddress, "eglGetProcAddress"); LGL_EGL(initialize, "eglInitialize"); LGL_EGL(bindApi, "eglBindAPI");
    LGL_EGL(chooseConfig, "eglChooseConfig"); LGL_EGL(createContext, "eglCreateContext"); LGL_EGL(makeCurrent, "eglMakeCurrent");
    LGL_EGL(destroyContext, "eglDestroyContext"); LGL_EGL(getError, "eglGetError");
    LGL_EGL(getCurrentContext, "eglGetCurrentContext"); LGL_EGL(getCurrentDisplay, "eglGetCurrentDisplay"); LGL_EGL(getCurrentSurface, "eglGetCurrentSurface");
#undef LGL_EGL
    if (lgl.getProcAddress) *(void**)&lgl.getPlatformDisplay = lgl.getProcAddress("eglGetPlatformDisplayEXT");
    if (!lgl.getProcAddress || !lgl.getPlatformDisplay || !lgl.initialize || !lgl.bindApi || !lgl.chooseConfig || !lgl.createContext || !lgl.makeCurrent || !lgl.destroyContext
        || !lgl.getCurrentContext || !lgl.getCurrentDisplay || !lgl.getCurrentSurface) {
        snprintf(lgl.erro, sizeof lgl.erro, "o EGL desta máquina não tem o que o Lume precisa"); return 0;
    }
#define LGL_GL(campo, nome) *(void**)&lgl.campo = lume_gl_proc(nome); if (!lgl.campo) { snprintf(lgl.erro, sizeof lgl.erro, "falta %s", nome); return 0; }
    LGL_GL(genFramebuffers, "glGenFramebuffers") LGL_GL(bindFramebuffer, "glBindFramebuffer") LGL_GL(deleteFramebuffers, "glDeleteFramebuffers")
    LGL_GL(framebufferTexture2D, "glFramebufferTexture2D") LGL_GL(framebufferRenderbuffer, "glFramebufferRenderbuffer")
    LGL_GL(checkFramebufferStatus, "glCheckFramebufferStatus") LGL_GL(genRenderbuffers, "glGenRenderbuffers")
    LGL_GL(bindRenderbuffer, "glBindRenderbuffer") LGL_GL(deleteRenderbuffers, "glDeleteRenderbuffers")
    LGL_GL(renderbufferStorage, "glRenderbufferStorage") LGL_GL(genTextures, "glGenTextures") LGL_GL(bindTexture, "glBindTexture")
    LGL_GL(deleteTextures, "glDeleteTextures") LGL_GL(texImage2D, "glTexImage2D") LGL_GL(texParameteri, "glTexParameteri")
    LGL_GL(readPixels, "glReadPixels") LGL_GL(pixelStorei, "glPixelStorei") LGL_GL(finish, "glFinish") LGL_GL(getString, "glGetString")
    LGL_GL(clearColor, "glClearColor") LGL_GL(clear, "glClear")
#undef LGL_GL
    lgl.libsOk = 1;
    return 1;
}

// Display EGL sem janela: primeiro o "surfaceless" do Mesa; se não houver, GBM no nó de render da placa.
static int lume_gl_display(void) {
    if (lgl.dpy) return 1;
    LglInt ma = 0, mi = 0;
    LglPtr d = lgl.getPlatformDisplay(LGL_EGL_PLATFORM_SURFACELESS, NULL, NULL);
    if (d && lgl.initialize(d, &ma, &mi)) { lgl.dpy = d; printf("[gl] EGL %d.%d sem janela (surfaceless)\n", ma, mi); return 1; }
    if (!lgl.libGbm) lgl.libGbm = dlopen("libgbm.so.1", RTLD_NOW | RTLD_GLOBAL);
    void* (*gbmCriar)(int) = NULL; *(void**)&gbmCriar = lume_gl_sym(lgl.libGbm, "gbm_create_device");
    if (gbmCriar) {
        static const char* const nos[] = {"/dev/dri/renderD128", "/dev/dri/renderD129", "/dev/dri/card0", NULL};
        for (int i = 0; nos[i] && !lgl.dpy; i++) {
            int fd = open(nos[i], O_RDWR | O_CLOEXEC); if (fd < 0) continue;
            void* g = gbmCriar(fd);
            d = g ? lgl.getPlatformDisplay(LGL_EGL_PLATFORM_GBM, g, NULL) : NULL;
            if (d && lgl.initialize(d, &ma, &mi)) { lgl.dpy = d; lgl.gbm = g; lgl.gbmFd = fd; printf("[gl] EGL %d.%d pelo GBM (%s)\n", ma, mi, nos[i]); }
            else close(fd);   // (o gbm_device fica: é pequeno e só acontece se o EGL recusar)
        }
    }
    if (!lgl.dpy) snprintf(lgl.erro, sizeof lgl.erro, "a placa de vídeo não abriu (EGL 0x%X)", lgl.getError ? (unsigned)lgl.getError() : 0u);
    return lgl.dpy != NULL;
}

// A tela do Lume (SDL) também usa a placa, na thread principal, e o SDL não percebe se outro contexto toma o
// lugar do dele: "eglSwapBuffers failed" a cada quadro e a TV parada na última imagem. Por isso, na thread
// principal, quem ativa o contexto do emulador guarda o da tela antes e devolve depois.
static void lume_gl_guarda_tela(void) {
    LglPtr c = lgl.getCurrentContext();
    if (c && c == lgl.ctx) return;   // já é o do emulador: o da tela foi guardado antes
    lgl.telaCtx = c; lgl.telaDpy = c ? lgl.getCurrentDisplay() : NULL;
    lgl.telaDraw = c ? lgl.getCurrentSurface(LGL_EGL_DRAW) : NULL; lgl.telaRead = c ? lgl.getCurrentSurface(LGL_EGL_READ) : NULL;
}
static void lume_gl_devolve_tela(void) {
    lgl.makeCurrent(lgl.dpy, NULL, NULL, NULL);
    if (lgl.telaCtx && !lgl.makeCurrent(lgl.telaDpy, lgl.telaDraw, lgl.telaRead, lgl.telaCtx)) printf("[gl] a tela do Lume não voltou (EGL 0x%X)\n", lgl.getError ? (unsigned)lgl.getError() : 0u);
    lgl.telaDpy = lgl.telaCtx = lgl.telaDraw = lgl.telaRead = NULL;
}

// Fecha o que sobrou do jogo anterior (contexto e área de desenho). Pode chamar sempre.
static void lume_gl_liberar(void) {
    if (lgl.ctx) {
        lume_gl_guarda_tela();
        lgl.makeCurrent(lgl.dpy, NULL, NULL, lgl.ctx);
        if (lgl.fbo) lgl.deleteFramebuffers(1, &lgl.fbo);
        if (lgl.tex) lgl.deleteTextures(1, &lgl.tex);
        if (lgl.rb) lgl.deleteRenderbuffers(1, &lgl.rb);
        lume_gl_devolve_tela();
        lgl.destroyContext(lgl.dpy, lgl.ctx);
    }
    lgl.ctx = NULL; lgl.fbo = lgl.tex = lgl.rb = 0; lgl.fboW = lgl.fboH = 0;
    lgl.ativo = lgl.resetFeito = 0;
    memset(&lgl.cb, 0, sizeof lgl.cb);
}

static int lume_gl_ativo(void) { return lgl.ativo; }
static const char* lume_gl_erro(void) { return lgl.erro; }

// RETRO_ENVIRONMENT_SET_HW_RENDER: aceita OpenGL ES 2/3 (o que o Mesa da GeForce oferece sem janela).
// OpenGL "de PC" (sem ES) é recusado: o emulador então avisa que não abre.
static int lume_gl_aceitar(struct retro_hw_render_callback* cb) {
    if (!cb) return 0;
    int ma, mi;
    switch (cb->context_type) {
        case RETRO_HW_CONTEXT_OPENGLES2: ma = 2; mi = 0; break;
        case RETRO_HW_CONTEXT_OPENGLES3: ma = 3; mi = 0; break;
        case RETRO_HW_CONTEXT_OPENGLES_VERSION: ma = (int)cb->version_major; mi = (int)cb->version_minor; break;
        default: snprintf(lgl.erro, sizeof lgl.erro, "o emulador pediu OpenGL sem ES (tipo %d)", (int)cb->context_type); printf("[gl] %s\n", lgl.erro); return 0;
    }
    lume_gl_liberar();
    if (!lume_gl_libs() || !lume_gl_display() || !lgl.bindApi(LGL_EGL_OPENGL_ES_API)) { printf("[gl] %s\n", lgl.erro); return 0; }
    LglInt want[] = {LGL_EGL_SURFACE_TYPE, 0, LGL_EGL_RENDERABLE_TYPE, ma >= 3 ? LGL_EGL_OPENGL_ES3_BIT : LGL_EGL_OPENGL_ES2_BIT,
                     LGL_EGL_RED_SIZE, 8, LGL_EGL_GREEN_SIZE, 8, LGL_EGL_BLUE_SIZE, 8, LGL_EGL_NONE};
    LglPtr cfg = NULL; LglInt n = 0;
    if (!lgl.chooseConfig(lgl.dpy, want, &cfg, 1, &n) || n < 1) cfg = NULL;   // NULL = EGL_NO_CONFIG_KHR (o Mesa aceita)
    LglInt attr[] = {LGL_EGL_CONTEXT_MAJOR, ma, LGL_EGL_CONTEXT_MINOR, mi, LGL_EGL_NONE};
    lume_gl_guarda_tela();
    lgl.ctx = lgl.createContext(lgl.dpy, cfg, NULL, attr);
    if (!lgl.ctx || !lgl.makeCurrent(lgl.dpy, NULL, NULL, lgl.ctx)) {
        snprintf(lgl.erro, sizeof lgl.erro, "a placa de vídeo recusou OpenGL ES %d.%d (EGL 0x%X)", ma, mi, (unsigned)lgl.getError());
        printf("[gl] %s\n", lgl.erro); lume_gl_liberar(); return 0;
    }
    const unsigned char* r = lgl.getString(LGL_GL_RENDERER);
    printf("[gl] OpenGL ES %d.%d em %s\n", ma, mi, r ? (const char*)r : "?");
    lume_gl_devolve_tela();   // a thread do emulador assume o contexto novo (lume_gl_thread_inicio)
    cb->get_current_framebuffer = lume_gl_fbo_atual;
    cb->get_proc_address = lume_gl_proc_core;
    lgl.cb = *cb; lgl.ativo = 1; lgl.erro[0] = 0;
    return 1;
}

// Área de desenho (FBO) do tamanho máximo que o emulador informa.
static int lume_gl_area(unsigned w, unsigned h) {
    if (w < 64) w = 64; if (h < 64) h = 64;
    if (lgl.fbo) lgl.deleteFramebuffers(1, &lgl.fbo); if (lgl.tex) lgl.deleteTextures(1, &lgl.tex); if (lgl.rb) lgl.deleteRenderbuffers(1, &lgl.rb);
    lgl.genTextures(1, &lgl.tex); lgl.bindTexture(LGL_GL_TEXTURE_2D, lgl.tex);
    lgl.texParameteri(LGL_GL_TEXTURE_2D, LGL_GL_TEXTURE_MIN_FILTER, LGL_GL_NEAREST); lgl.texParameteri(LGL_GL_TEXTURE_2D, LGL_GL_TEXTURE_MAG_FILTER, LGL_GL_NEAREST);
    lgl.texImage2D(LGL_GL_TEXTURE_2D, 0, LGL_GL_RGBA, (int)w, (int)h, 0, LGL_GL_RGBA, LGL_GL_UNSIGNED_BYTE, NULL);
    lgl.bindTexture(LGL_GL_TEXTURE_2D, 0);
    lgl.genFramebuffers(1, &lgl.fbo); lgl.bindFramebuffer(LGL_GL_FRAMEBUFFER, lgl.fbo);
    lgl.framebufferTexture2D(LGL_GL_FRAMEBUFFER, LGL_GL_COLOR_ATTACHMENT0, LGL_GL_TEXTURE_2D, lgl.tex, 0);
    if (lgl.cb.depth || lgl.cb.stencil) {
        lgl.genRenderbuffers(1, &lgl.rb); lgl.bindRenderbuffer(LGL_GL_RENDERBUFFER, lgl.rb);
        lgl.renderbufferStorage(LGL_GL_RENDERBUFFER, LGL_GL_DEPTH24_STENCIL8, (int)w, (int)h);
        lgl.framebufferRenderbuffer(LGL_GL_FRAMEBUFFER, LGL_GL_DEPTH_ATTACHMENT, LGL_GL_RENDERBUFFER, lgl.rb);
        if (lgl.cb.stencil) lgl.framebufferRenderbuffer(LGL_GL_FRAMEBUFFER, LGL_GL_STENCIL_ATTACHMENT, LGL_GL_RENDERBUFFER, lgl.rb);
        lgl.bindRenderbuffer(LGL_GL_RENDERBUFFER, 0);
    }
    unsigned st = lgl.checkFramebufferStatus(LGL_GL_FRAMEBUFFER);
    if (st != LGL_GL_FRAMEBUFFER_COMPLETE) { snprintf(lgl.erro, sizeof lgl.erro, "área de desenho incompleta (0x%X)", st); printf("[gl] %s\n", lgl.erro); return 0; }
    // memória nova da placa vem com restos de outras imagens: começa preta (o N64 não desenha nas bordas)
    lgl.clearColor(0, 0, 0, 1); lgl.clear(LGL_GL_COLOR_BUFFER_BIT);
    lgl.fboW = w; lgl.fboH = h;
    printf("[gl] área de desenho %ux%u\n", w, h);
    return 1;
}

// Início da thread do emulador (é ela que chama retro_run): o contexto passa a ser dela e, na primeira
// vez, o emulador prepara os seus recursos de vídeo (context_reset).
static int lume_gl_thread_inicio(unsigned maxW, unsigned maxH) {
    if (!lgl.ativo) return 1;
    if (!lgl.makeCurrent(lgl.dpy, NULL, NULL, lgl.ctx)) { snprintf(lgl.erro, sizeof lgl.erro, "contexto da placa não ativou (EGL 0x%X)", (unsigned)lgl.getError()); return 0; }
    if (!lgl.fbo && !lume_gl_area(maxW, maxH)) return 0;
    if (!lgl.resetFeito) { lgl.resetFeito = 1; if (lgl.cb.context_reset) lgl.cb.context_reset(); }
    return 1;
}
// Fim da thread do emulador: solta o contexto (a thread principal fecha o jogo com ele depois).
static void lume_gl_thread_fim(void) {
    if (!lgl.ativo) return;
    lgl.finish();
    lgl.makeCurrent(lgl.dpy, NULL, NULL, NULL);
}
// Antes do unload_game (thread principal): o contexto vem para cá e o emulador solta os recursos dele.
static void lume_gl_antes_de_fechar(void) {
    if (!lgl.ativo) return;
    lume_gl_guarda_tela();   // devolvido no lume_gl_liberar, depois do unload_game
    lgl.makeCurrent(lgl.dpy, NULL, NULL, lgl.ctx);
    if (lgl.resetFeito && lgl.cb.context_destroy) lgl.cb.context_destroy();
    lgl.resetFeito = 0;
}

// Quadro pronto (data == RETRO_HW_FRAME_BUFFER_VALID): lê a área de desenho e devolve em XRGB8888
// (0xFFRRGGBB por pixel, de cima para baixo), no formato que o videoRefresh do Lume já entende.
static const void* lume_gl_ler(unsigned* w, unsigned* h, size_t* pitch) {
    if (!lgl.ativo || !lgl.fbo || !*w || !*h) return NULL;
    if (*w > lgl.fboW) *w = lgl.fboW;
    if (*h > lgl.fboH) *h = lgl.fboH;
    size_t n = (size_t)*w * *h;
    if (n > lgl.cap) {
        free(lgl.tmp); free(lgl.saida);
        lgl.tmp = (uint8_t*)malloc(n * 4); lgl.saida = (uint32_t*)malloc(n * 4);
        if (!lgl.tmp || !lgl.saida) { free(lgl.tmp); free(lgl.saida); lgl.tmp = NULL; lgl.saida = NULL; lgl.cap = 0; return NULL; }
        lgl.cap = n;
    }
    lgl.bindFramebuffer(LGL_GL_FRAMEBUFFER, lgl.fbo);
    lgl.pixelStorei(LGL_GL_PACK_ALIGNMENT, 4);
    lgl.readPixels(0, 0, (int)*w, (int)*h, LGL_GL_RGBA, LGL_GL_UNSIGNED_BYTE, lgl.tmp);
    for (unsigned y = 0; y < *h; y++) {
        // o OpenGL guarda de baixo para cima: bottom_left_origin = a primeira linha lida é a de baixo
        unsigned origem = lgl.cb.bottom_left_origin ? *h - 1 - y : y;
        const uint8_t* s = lgl.tmp + (size_t)origem * *w * 4;
        uint32_t* d = lgl.saida + (size_t)y * *w;
        for (unsigned x = 0; x < *w; x++, s += 4) d[x] = 0xFF000000u | ((uint32_t)s[0] << 16) | ((uint32_t)s[1] << 8) | s[2];
    }
    *pitch = (size_t)*w * 4;
    return lgl.saida;
}
