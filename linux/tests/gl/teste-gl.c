// Emuladores que desenham com a placa de vídeo (N64): o Lume cria o contexto OpenGL ES sem janela, o core
// desenha na área que o Lume entrega (get_current_framebuffer) e o quadro volta em XRGB8888, de cima para
// baixo, para o mesmo caminho dos outros emuladores. Core inventado: pinta tudo de azul (20 40 80) e a
// linha de baixo de vermelho. OpenGL "de PC" (sem ES) é recusado.
#include "lume_linux_gl.h"
static int resets = 0, destroys = 0;
static void RETRO_CALLCONV reset(void) { resets++; }
static void RETRO_CALLCONV destroy(void) { destroys++; }
int main(void) {
    struct retro_hw_render_callback cb; memset(&cb, 0, sizeof cb);
    cb.context_type = RETRO_HW_CONTEXT_OPENGLES3; cb.context_reset = reset; cb.context_destroy = destroy;
    cb.depth = true; cb.stencil = true; cb.bottom_left_origin = true;
    struct retro_hw_render_callback pc = cb; pc.context_type = RETRO_HW_CONTEXT_OPENGL;
    printf("opengl_pc=%d\n", lume_gl_aceitar(&pc));
    int ok = lume_gl_aceitar(&cb);
    printf("aceitou=%d callbacks=%d\n", ok, cb.get_current_framebuffer && cb.get_proc_address);
    if (!ok) { printf("erro=%s\n", lume_gl_erro()); return 1; }
    int th = lume_gl_thread_inicio(64, 32);   // (antes do printf: a ordem dos argumentos não é garantida)
    printf("thread=%d resets=%d\n", th, resets);

    // o "core": só usa o que o Lume entrega (get_proc_address e get_current_framebuffer)
    void (*bind)(unsigned, unsigned); void (*viewport)(int, int, int, int); void (*cor)(float, float, float, float);
    void (*limpa)(unsigned); void (*liga)(unsigned); void (*desliga)(unsigned); void (*recorte)(int, int, int, int);
    *(void**)&bind = (void*)cb.get_proc_address("glBindFramebuffer"); *(void**)&viewport = (void*)cb.get_proc_address("glViewport");
    *(void**)&cor = (void*)cb.get_proc_address("glClearColor"); *(void**)&limpa = (void*)cb.get_proc_address("glClear");
    *(void**)&liga = (void*)cb.get_proc_address("glEnable"); *(void**)&desliga = (void*)cb.get_proc_address("glDisable");
    *(void**)&recorte = (void*)cb.get_proc_address("glScissor");
    if (!bind || !viewport || !cor || !limpa || !liga || !desliga || !recorte) { printf("faltou função do GLES\n"); return 1; }
    bind(0x8D40, (unsigned)cb.get_current_framebuffer());
    viewport(0, 0, 16, 8); cor(0x20 / 255.0f, 0x40 / 255.0f, 0x80 / 255.0f, 1); limpa(0x4000);
    liga(0x0C11); recorte(0, 0, 16, 1); cor(1, 0, 0, 1); limpa(0x4000); desliga(0x0C11);   // linha de baixo (y = 0 no GL)

    unsigned w = 16, h = 8; size_t pitch = 0;
    const uint32_t* px = (const uint32_t*)lume_gl_ler(&w, &h, &pitch);
    printf("quadro=%ux%u pitch=%u cima=%08X baixo=%08X\n", w, h, (unsigned)pitch, px ? px[0] : 0u, px ? px[(h - 1) * w] : 0u);
    lume_gl_thread_fim(); lume_gl_antes_de_fechar(); lume_gl_liberar();
    printf("destroys=%d ativo=%d\n", destroys, lume_gl_ativo());
    return 0;
}
