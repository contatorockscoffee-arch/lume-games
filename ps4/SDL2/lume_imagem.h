// Onde a imagem do jogo (cw x ch, proporção aspect) fica numa tela W x H. escala: 0 = proporção certa,
// 1 = pixels inteiros na altura (se a imagem ainda ocupar 70% dela), 2 = esticar na tela toda. Usado pela ampliação no processador e na placa de vídeo.
#pragma once
static inline void lume_imagem_rect(int W, int H, int ch, float aspect, int escala, int* dx, int* dy, int* dw, int* dh) {
    if (escala == 2) { *dw = W; *dh = H; }
    else {
        *dh = H; *dw = (int)(H * aspect + .5f);
        if (*dw > W) { *dw = W; *dh = (int)(W / aspect + .5f); }
        if (escala == 1 && *dh >= ch) {
            int h = *dh / ch * ch;
            if (h * 10 >= *dh * 7) { *dh = h; *dw = (int)(h * aspect + .5f); if (*dw > W) *dw = W; }
        }
    }
    *dx = (W - *dw) / 2; *dy = (H - *dh) / 2;
}
