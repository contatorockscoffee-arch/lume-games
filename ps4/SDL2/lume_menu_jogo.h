// Duas telas que não usam o catálogo: a abertura do Lume e o menu por cima do jogo (L3 + R3). Incluído por lume_core.cpp.
#pragma once

// ---------------------------------------------------------------- abertura (acompanha abertura.wav)
// O ponto cai (0 a 0,30 s), o L cresce a partir dele (até 0,75), o nome aparece (0,80). saiMs >= 0: a marca some e a tela do Lume entra.
static Masc nomeLume = {0, 0, 0, 0};      // só a forma: a cor é a do texto do tema
static void desenhaAbertura(int ms, int saiMs) {
    static Masc l = {0, 0, 0, 0}, p = {0, 0, 0, 0}; const int W = 676, H = 220; int x = (SW - W) / 2, y = (SH - H) / 2; float k = H / 83.f;
    if (!l.m) { l = mascNova(200, 221); p = mascNova(200, 221); } if (!l.m || !p.m) return;
    mzero(l.m, (size_t)l.w * l.h); mzero(p.m, (size_t)p.w * p.h); marcaPinta(l, p, k, curva((ms - 300) / 450.f)); l.id = serieNova(); p.id = serieNova();
    float tom[3] = {(float)T->tom.r, (float)T->tom.g, (float)T->tom.b}; drawFundo(tom, false); float f = saiMs < 0 ? 1 : 1 - curva(saiMs / 260.f), cai = curva(ms / 300.f); gAlfa = (int)(255 * f);
    if (ms > 300) drawMasc(l, x, y, T->brasa); int a0 = gAlfa; gAlfa = (int)(a0 * cai); glowRound(x + 152, y + 173 - (int)((1 - cai) * 220), 34, 34, 17, 46, withA(T->brilho, 180)); drawMasc(p, x, y - (int)((1 - cai) * 220), T->ponto); gAlfa = a0;
    if (ms > 800) { float n = curva((ms - 800) / 320.f); gAlfa = (int)(a0 * n); drawMasc(nomeLume, x + 265 + (int)((1 - n) * 24), y + H - 129, T->texto); } gAlfa = 255;
}

// ---------------------------------------------------------------- menu do jogo: painel à esquerda, com o jogo parado atrás
// Sempre escuro, para não ofuscar. Sem memória para a foto do jogo (m->fundo nulo), o painel fica cheio e só ele é pintado.
static const int MJ_W = 640, MJ_Y = 222, MJ_FIM = 918;
static int mjAlt(const LumeMenu* m) { return m->linhas2 ? 92 : 72; }
static int mjCabe(const LumeMenu* m) { return (MJ_FIM - MJ_Y + 8) / mjAlt(m); }
static void desenhaMenuJogo(const LumeMenu* m) {
    const bool foto = m->fundo != 0; float e = foto ? curva(m->entra) : 1; int x0 = estreita() ? 56 : 72, w = MJ_W - x0 - 36; const int ah = mjAlt(m), cabe = mjCabe(m);
    if (foto) { drawFoto(m->fundo, m->fundoId); fillRect(0, 0, SW, SH, withA(C_PRETO, (int)(71 * e))); CAMADA_NOVA(); gDx = (int)((e - 1) * MJ_W); fillRect(0, 0, MJ_W, SH, withA(T->carvao, 225)); fillRect(MJ_W, 0, 2, SH, withA(T->linha, 200)); } else fillRect(0, 0, MJ_W, SH, T->carvao);
    int tx = x0; if (m->capa) { static Img c = {0, 0, 0, 0, false}; static u32 de = 0; if (de != m->capaId || !c.px) { Img s = imgFromARGB(m->capa, m->capaW, m->capaH); imgFree(c); c = resample(s, 96, 128); imgFree(s); de = m->capaId; } drawImg(c, x0, 64, 12); tx += 120; }
    int n = wrapText(LF_M36, 0, 0, m->titulo, T->texto, MJ_W - 36 - tx, 44, 2, false), ty = 64 + (128 - n * 44 - 36) / 2; wrapText(LF_M36, tx, ty, m->titulo, T->texto, MJ_W - 36 - tx, 44, 2, true); drawTextFit(LF_R24, tx, ty + n * 44 + 2, m->sub, T->apoio, MJ_W - 36 - tx);
    int ini = iclamp(m->sel - cabe / 2, 0, imax(0, m->n - cabe));
    for (int i = ini; i < m->n && i < ini + cabe; i++) {
        const LumeMenuItem& it = m->itens[i]; bool f = i == m->sel; int y = MJ_Y + (i - ini) * ah, h = ah - 8, nx = x0 + 24; Col c = f ? T->sobreBrasa : it.perigo ? T->erro : T->texto, cv = f ? T->sobreBrasa : T->apoio;
        if (f) fillRound(x0, y, w, h, 20, T->brasa); if (it.icone >= 0) { drawIcone(it.icone, x0 + 38, y + h / 2, 30, c, 20); nx = x0 + 72; } marcaLinha(x0, y, w, h, it.nome); int dir = x0 + w - 22; bool v = it.valor && *it.valor;
        if (m->linhas2 && v) { drawTextFit(LF_M24, nx, y + 10, it.nome, c, dir - nx); int vx = nx; if (f && it.setas) { drawIcone(IC_ESQ, vx + 10, y + 60, 22, c, 28); vx += 28; } vx = drawTextFit(LF_R24, vx, y + 44, it.valor, cv, dir - vx - 34); if (f && it.setas) drawIcone(IC_DIR, vx + 18, y + 60, 22, c, 28); }
        else {
            int nw = textW(LF_M28, it.nome), s = f && it.setas ? 28 : 0, vw = v ? imin(textW(LF_R24, it.valor), imax(w / 3, dir - nx - nw - 24 - 2 * s)) : 0;
            if (v) { if (s) { drawIcone(IC_ESQ, dir - vw - s - 18, y + h / 2, 22, c, 28); drawIcone(IC_DIR, dir - 10, y + h / 2, 22, c, 28); } drawTextFit(LF_R24, dir - s - vw, textYCenter(LF_R24, y, h), it.valor, cv, vw); }
            drawTextFit(LF_M28, nx, textYCenter(LF_M28, y, h), it.nome, c, dir - nx - (v ? vw + 2 * s + 16 : 0));
        }
    }
    rolagem(MJ_W - 22, MJ_Y, cabe * ah - 8, (float)ini, cabe, m->n);
    if (m->rodape) wrapText(LF_R24, x0, 926, m->rodape, T->apoio, w, 32, 2, true);
    dicasLimpa(); dica(B_X, m->dicaX ? m->dicaX : "Escolher"); if (m->n && m->itens[m->sel].setas) dica(B_DIR, "Mudar"); dica(B_BOLA, m->dicaBola ? m->dicaBola : "Voltar"); dicasDesenha(x0, MJ_W - 20, DICA_CY, T->chapa2); gDx = 0;
    if (foto && m->previaTxt) {       // como estava o jogo quando o espaço foi salvo
        int pw = imin(560, SW - MJ_W - 2 * 64), px = MJ_W + (SW - MJ_W - pw) / 2, ph = m->previa ? pw * m->previaH / imax(1, m->previaW) : 200, py = 300; CAMADA_NOVA(); fillRound(px - 20, py - 20, pw + 40, ph + 92, 28, withA(T->carvao, 235));
        if (m->previa) { static Img v = {0, 0, 0, 0, false}; static u32 de = 0; if (de != m->previaId || v.w != pw || v.h != ph) { Img s = imgFromARGB(m->previa, m->previaW, m->previaH); imgFree(v); v = resample(s, pw, ph); imgFree(s); de = m->previaId; } drawImg(v, px, py, 14); }
        else { fillRound(px, py, pw, ph, 14, T->chapa); drawTextC(LF_R24, px + pw / 2, textYCenter(LF_R24, py, ph), "Sem imagem deste espaço", T->apoio); }
        drawTextFitC(LF_M24, px + pw / 2, textYCenter(LF_M24, py + ph, 72), m->previaTxt, T->texto, pw);
    }
    if (m->pergunta) {                // Reiniciar e Sair: começa em Cancelar
        int jw = imin(760, SW - 48), tl = wrapText(LF_R28, 0, 0, m->perguntaTxt, T->apoio, jw - 112, 40, 4, false), jh = 44 + 62 + tl * 40 + 24 + 68 + 48, jx = (SW - jw) / 2, jy = foto ? (SH - jh) / 2 : 300; CAMADA_NOVA(); if (foto) fillRect(0, 0, SW, SH, withA(C_PRETO, 130)); CAMADA_NOVA();
        if (!foto) { jw = MJ_W - 24; jx = 12; tl = wrapText(LF_R28, 0, 0, m->perguntaTxt, T->apoio, jw - 112, 40, 4, false); jh = 44 + 62 + tl * 40 + 24 + 68 + 48; }
        fillRound(jx, jy, jw, jh, 28, T->chapa); drawTextFit(LF_L40, jx + 56, jy + 40, m->pergunta, T->texto, jw - 112); wrapText(LF_R28, jx + 56, jy + 106, m->perguntaTxt, T->apoio, jw - 112, 40, 4, true); int by = jy + jh - 48 - 68, bw = (jw - 112 - 20) / 2;
        acaoJanela(jx + 56, by, bw, 68, m->perguntaSim, m->perguntaSel == 0, true); acaoJanela(jx + 76 + bw, by, bw, 68, "Cancelar", m->perguntaSel == 1);
    }
}
