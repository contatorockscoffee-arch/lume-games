// Configurações do Bartop lidas do settings.txt do Lume (lume_linux_setting_txt) e a resolução escolhida
// (lume_linux_res_txt). Dados inventados.
#include "lume_linux_tela.h"
int main(void) {
    const char* st = "grid=1\nsom=1\ntela_res=7\ntela_formato=1\nscale=2\n";
    int w, h;
    printf("som=%d res=%d formato=%d falta=%d nulo=%d\n", lume_linux_setting_txt(st, "som"), lume_linux_setting_txt(st, "tela_res"),
           lume_linux_setting_txt(st, "tela_formato"), lume_linux_setting_txt(st, "hud"), lume_linux_setting_txt(NULL, "som"));
    int a = lume_linux_res_txt("1024x768", &w, &h); printf("1024x768 -> %d %dx%d\n", a, w, h);
    a = lume_linux_res_txt("Automática", &w, &h); printf("Automática -> %d %dx%d\n", a, w, h);
    SDL_Rect r = lume_linux_fit(1920, 1080, 800, 600); printf("fit 800x600 -> %d,%d %dx%d\n", r.x, r.y, r.w, r.h);
    // largura do desenho: projetor 800x600, 1024x768, 1280x1024, TVs e 16:10
    printf("largura %d %d %d %d %d %d %d\n", lume_linux_largura(800, 600), lume_linux_largura(1024, 768), lume_linux_largura(1280, 1024), lume_linux_largura(1360, 768), lume_linux_largura(1920, 1080), lume_linux_largura(1280, 800), lume_linux_largura(0, 0));
    r = lume_linux_fit(1440, 1080, 800, 600); printf("4:3 800x600 -> %d,%d %dx%d\n", r.x, r.y, r.w, r.h);
    return 0;
}
