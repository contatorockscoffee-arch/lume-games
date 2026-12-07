// Lume no Linux: projetor em VGA (adaptador HDMI-VGA) que recebe 800x600 com o sincronismo trocado.
//
// Com um Dell 1210S num adaptador HDMI-VGA, o EDID que chega pede 800x600 a 60 Hz com sincronismo negativo; o padrão
// (VESA DMT) é positivo. No VGA o projetor deduz a resolução pelas frequências e pela polaridade: com a negativa, ele
// parece confundir o sinal com 640x350, que tem quase a mesma frequência de linha (37,86 e 37,88 kHz), e só
// mostra esse pedaço da imagem: some a direita e a parte de baixo. O SDL usa o modo do EDID e não deixa escolher
// entre dois modos de mesmo tamanho e frequência; por isso a correção é feita no pedido que vai ao kernel.
//
// ioctl daqui vale para o programa todo (o libdrm chama esta); fora do pedido de modo, é a mesma chamada do sistema.
#include <stdarg.h>
#include <stdio.h>
#include <stdint.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <drm/drm.h>
#include <drm/drm_mode.h>

// 800x600 a 60 Hz nas medidas do padrão: passa o sincronismo para positivo. Devolve 1 se mudou.
extern "C" int lume_linux_modo_padrao(struct drm_mode_modeinfo* m) {
    const uint32_t pol = DRM_MODE_FLAG_PHSYNC | DRM_MODE_FLAG_NHSYNC | DRM_MODE_FLAG_PVSYNC | DRM_MODE_FLAG_NVSYNC;
    const uint32_t pos = DRM_MODE_FLAG_PHSYNC | DRM_MODE_FLAG_PVSYNC;
    if (m->clock != 40000 || m->hdisplay != 800 || m->hsync_start != 840 || m->hsync_end != 968 || m->htotal != 1056 ||
        m->vdisplay != 600 || m->vsync_start != 601 || m->vsync_end != 605 || m->vtotal != 628) return 0;
    if ((m->flags & pol) == pos) return 0;
    m->flags = (m->flags & ~pol) | pos;
    return 1;
}

extern "C" int ioctl(int fd, unsigned long req, ...) noexcept {
    va_list ap; va_start(ap, req); void* arg = va_arg(ap, void*); va_end(ap);
    if (req == DRM_IOCTL_MODE_SETCRTC && arg) {
        struct drm_mode_crtc c = *(struct drm_mode_crtc*)arg;
        if (c.mode_valid && lume_linux_modo_padrao(&c.mode)) {
            int r = (int)syscall(SYS_ioctl, fd, req, &c);
            static int avisou = 0;
            if (!avisou) { avisou = 1; printf("[linux] 800x600: sincronismo no padrão (%s)\n", r ? "recusado" : "ok"); }
            if (r == 0) return 0;   // recusado: segue com o modo que o monitor pediu
        }
    }
    return (int)syscall(SYS_ioctl, fd, req, arg);
}
