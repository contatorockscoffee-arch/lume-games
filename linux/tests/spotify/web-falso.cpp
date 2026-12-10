// Chrome de mentira para o teste do painel (teste-painel.cpp): no lugar do linux/app/compat/lume_web.cpp, anota
// cada pedido em web_registro ("mouse X Y TIPO;", "js ...;", "iniciar URL LxA;") e entrega uma imagem inventada.
#include "lume_web.h"
#include <stdio.h>
#include <string.h>

char web_registro[8192]; int web_quadros_ligados = 0, web_rodando_falso = 0;
static void anota(const char* t) { size_t n = strlen(web_registro); snprintf(web_registro + n, sizeof web_registro - n, "%s;", t); }

int lume_web_iniciar(const char* chrome, const char* perfil, const char* url, int w, int h) {
    (void)chrome; (void)perfil; char t[400]; snprintf(t, sizeof t, "iniciar %s %dx%d", url, w, h); anota(t); web_rodando_falso = 1; return 0;
}
void lume_web_parar(void) { anota("parar"); web_rodando_falso = 0; }
int lume_web_rodando(void) { return web_rodando_falso; }
int lume_web_conectado(void) { return web_rodando_falso; }
void lume_web_quadros(int ligado) { web_quadros_ligados = ligado; }
void lume_web_tamanho(int w, int h) { char t[64]; snprintf(t, sizeof t, "tamanho %dx%d", w, h); anota(t); }
int lume_web_quadro(uint32_t* px, int w, int h, uint32_t* versao) {
    if (!web_rodando_falso || *versao == 1) return 0;   // versão 1 = já entregue
    for (int i = 0; i < w * h; i++) px[i] = 0x00ABCDEF;
    *versao = 1; return 1;
}
uint32_t lume_web_versao(void) { return web_rodando_falso ? 1 : 0; }
void lume_web_mouse(int x, int y, int tipo) { char t[64]; snprintf(t, sizeof t, "mouse %d %d %d", x, y, tipo); anota(t); }
void lume_web_rolar(int x, int y, int dy) { char t[64]; snprintf(t, sizeof t, "rolar %d %d %d", x, y, dy); anota(t); }
void lume_web_tecla(const char* nome) { char t[64]; snprintf(t, sizeof t, "tecla %s", nome); anota(t); }
void lume_web_texto(const char* utf8) { char t[64]; snprintf(t, sizeof t, "texto %s", utf8); anota(t); }
void lume_web_js(const char* expr) { char t[400]; snprintf(t, sizeof t, "js %s", expr); anota(t); }
void lume_web_ir(const char* url) { char t[300]; snprintf(t, sizeof t, "ir %s", url); anota(t); }
