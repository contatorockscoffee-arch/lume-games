// Sinal de 800x600 (lume_modo.cpp): só o modo de 800x600 a 60 Hz com sincronismo fora do padrão muda.
// O resultado sai no stderr: o stdout leva o aviso do próprio lume_modo.cpp.
#include <stdio.h>
#include <errno.h>
#include <fcntl.h>
#include <sys/ioctl.h>
#include <unistd.h>
#include <drm/drm.h>
#include <drm/drm_mode.h>
extern "C" int lume_linux_modo_padrao(struct drm_mode_modeinfo* m);
static drm_mode_modeinfo modo(int clk, int a, int b, int c, int d, int e, int f, int g, int h, unsigned fl) {
    drm_mode_modeinfo m = {}; m.clock = clk; m.hdisplay = a; m.hsync_start = b; m.hsync_end = c; m.htotal = d;
    m.vdisplay = e; m.vsync_start = f; m.vsync_end = g; m.vtotal = h; m.flags = fl; return m;
}
static void ve(drm_mode_modeinfo m) { int r = lume_linux_modo_padrao(&m); fprintf(stderr, "%d:%x ", r, m.flags); }
int main() {
    ve(modo(40000, 800, 840, 968, 1056, 600, 601, 605, 628, 0xa));     // o que chega pelo adaptador: vira 5 (positivo)
    ve(modo(40000, 800, 840, 968, 1056, 600, 601, 605, 628, 0x5));     // já no padrão
    ve(modo(65000, 1024, 1048, 1184, 1344, 768, 771, 777, 806, 0xa));  // 1024x768: negativo é o padrão dele
    ve(modo(148500, 1920, 2008, 2052, 2200, 1080, 1084, 1089, 1125, 0x5));
    // as outras chamadas seguem iguais
    int p[2], n = -1; if (pipe(p) || write(p[1], "abc", 3) != 3) return 1;
    int r = ioctl(p[0], FIONREAD, &n); fprintf(stderr, "%d:%d ", r, n);
    drm_mode_crtc c = {}; c.mode_valid = 1; c.mode = modo(40000, 800, 840, 968, 1056, 600, 601, 605, 628, 0xa);
    errno = 0; r = ioctl(open("/dev/null", O_RDWR), DRM_IOCTL_MODE_SETCRTC, &c); fprintf(stderr, "%d:%d:%x\n", r, errno == ENOTTY, c.mode.flags);
}
