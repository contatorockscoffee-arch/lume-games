// Peças do visual (docs/visual/README.md): símbolos dos botões, dicas, botões, linhas, janelas, teclado e capas prontas.
// Toda tela usa estas peças; nenhuma desenha a própria janela ou o próprio botão. Incluído por lume_core.cpp.
#pragma once

// ---------------------------------------------------------------- medidas
static bool estreita() { return SW < 1700; }                       // 4:3 (1440x1080)
static int MX() { return estreita() ? 72 : 40; }                   // margem dos lados (2.6.3: 96 -> 40 na tela larga, para aproveitar a TV)
static int LARG() { return SW - 2 * MX(); }
static const int DICA_CY = 1036, CORPO_Y = 224, CORPO_FIM = 990;   // 2.6.3: tudo 26 px mais para cima e 14 a 28 mais para baixo (até a borda segura de 20 px); o corpo nunca passa daqui: embaixo ficam as dicas e os avisos

// ---------------------------------------------------------------- ícones (traços numa grade de 24, pintados uma vez por tamanho)
enum { IC_X, IC_BOLA, IC_QUADRADO, IC_TRIANGULO, IC_PLAY, IC_SALVAR, IC_CARREGAR, IC_CONTROLE, IC_TELA, IC_LINHAS, IC_REINICIAR, IC_SAIR, IC_DISCO, IC_GENTE, IC_CONTADOR,
       IC_OPCOES, IC_LIGAR, IC_CERTO, IC_ESTRELA, IC_BAIXAR, IC_ALERTA, IC_BUSCA, IC_ESQ, IC_DIR, IC_CIMA, IC_BAIXO, IC_PAUSA, IC_PESSOA, IC_MENU, IC_TAMANHO, IC_DIRECIONAL, IC_TOTAL };
// traços: x1 y1 x2 y2 ...; -1 termina. Um círculo é {-2, cx, cy, raio}. Tudo em décimos da grade de 24.
static const i16 IC_TRACOS[IC_TOTAL][64] = {
    {50, 50, 190, 190, 190, 50, 50, 190, -1}, {-2, 120, 120, 80, -1}, {50, 50, 190, 50, 190, 50, 190, 190, 190, 190, 50, 190, 50, 190, 50, 50, -1}, {120, 40, 210, 190, 210, 190, 30, 190, 30, 190, 120, 40, -1},
    {65, 50, 65, 190, 65, 190, 175, 120, 175, 120, 65, 50, -1},
    {50, 40, 160, 40, 160, 40, 190, 70, 190, 70, 190, 200, 190, 200, 50, 200, 50, 200, 50, 40, 80, 40, 80, 90, 80, 90, 150, 90, 150, 90, 150, 40, 80, 200, 80, 140, 80, 140, 160, 140, 160, 140, 160, 200, -1},
    {40, 55, 100, 55, 100, 55, 120, 75, 120, 75, 200, 75, 200, 75, 200, 185, 200, 185, 40, 185, 40, 185, 40, 55, 120, 105, 120, 155, 100, 135, 120, 155, 140, 135, 120, 155, -1},
    {70, 75, 170, 75, 170, 75, 205, 100, 205, 100, 215, 160, 215, 160, 190, 165, 190, 165, 155, 140, 155, 140, 85, 140, 85, 140, 50, 165, 50, 165, 25, 160, 25, 160, 35, 100, 35, 100, 70, 75, 80, 95, 80, 120, 67, 108, 93, 108, 160, 108, 161, 108, -1},
    {30, 45, 210, 45, 210, 45, 210, 160, 210, 160, 30, 160, 30, 160, 30, 45, 90, 200, 150, 200, -1},
    {40, 60, 200, 60, 40, 100, 200, 100, 40, 140, 200, 140, 40, 180, 200, 180, -1},
    {50, 122, 60, 160, 60, 160, 90, 187, 90, 187, 130, 191, 130, 191, 168, 172, 168, 172, 189, 135, 189, 135, 184, 92, 184, 92, 155, 61, 155, 61, 112, 52, 112, 52, 70, 72, 50, 42, 50, 82, 50, 82, 90, 82, -1},
    {100, 40, 50, 40, 50, 40, 50, 200, 50, 200, 100, 200, 140, 80, 180, 120, 180, 120, 140, 160, 180, 120, 90, 120, -1},
    {-2, 120, 120, 85, -2, 120, 120, 22, -1}, {-2, 90, 85, 35, -2, 170, 95, 25, 30, 190, 45, 150, 45, 150, 135, 150, 135, 150, 150, 190, 170, 150, 200, 150, 200, 150, 215, 180, -1},
    {40, 190, 40, 120, 95, 190, 95, 60, 150, 190, 150, 100, 205, 190, 205, 40, -1},
    {40, 70, 120, 70, 160, 70, 200, 70, -2, 140, 70, 20, 40, 165, 70, 165, 110, 165, 200, 165, -2, 90, 165, 20, -1}, {120, 35, 120, 115, 75, 65, 48, 110, 48, 110, 55, 160, 55, 160, 95, 195, 95, 195, 145, 195, 145, 195, 185, 160, 185, 160, 192, 110, 192, 110, 165, 65, -1},
    {50, 120, 100, 170, 100, 170, 190, 70, -1},
    {120, 30, 145, 90, 145, 90, 210, 95, 210, 95, 160, 135, 160, 135, 175, 200, 175, 200, 120, 165, 120, 165, 65, 200, 65, 200, 80, 135, 80, 135, 30, 95, 30, 95, 95, 90, 95, 90, 120, 30, -1},
    {120, 40, 120, 150, 75, 108, 120, 152, 165, 108, 120, 152, 50, 198, 190, 198, -1}, {120, 45, 120, 135, 120, 180, 120, 182, -1}, {-2, 105, 105, 65, 155, 155, 200, 200, -1},
    {145, 60, 85, 120, 85, 120, 145, 180, -1}, {95, 60, 155, 120, 155, 120, 95, 180, -1}, {60, 145, 120, 85, 120, 85, 180, 145, -1}, {60, 95, 120, 155, 120, 155, 180, 95, -1},
    {85, 50, 85, 190, 155, 50, 155, 190, -1}, {-2, 120, 80, 40, 45, 200, 60, 160, 60, 160, 95, 145, 95, 145, 145, 145, 145, 145, 180, 160, 180, 160, 195, 200, -1}, {50, 70, 190, 70, 50, 120, 190, 120, 50, 170, 190, 170, -1},
    {40, 90, 40, 40, 40, 40, 90, 40, 150, 40, 200, 40, 200, 40, 200, 90, 200, 150, 200, 200, 200, 200, 150, 200, 90, 200, 40, 200, 40, 200, 40, 150, -1},
    {90, 30, 150, 30, 150, 30, 150, 90, 150, 90, 210, 90, 210, 90, 210, 150, 210, 150, 150, 150, 150, 150, 150, 210, 90, 210, 150, 210, 90, 210, 90, 150, 90, 150, 30, 150, 30, 150, 30, 90, 30, 90, 90, 90, 90, 90, 90, 30, -1},
};
struct IconePronto { int ic, tam, esp, larg; Masc m; }; static IconePronto icones[128]; static int nIcone = 0;
// Desenho do ícone centrado pela TINTA: a caixa dos traços vai para o meio, não a grade de 24.
static const Masc* icone(int ic, int tam, int esp10) {   // esp10: espessura em décimos da grade de 24
    for (int i = 0; i < nIcone; i++) if (icones[i].ic == ic && icones[i].tam == tam && icones[i].esp == esp10) return &icones[i].m;
    if (nIcone >= 128) return 0;
    Masc m = mascNova(tam + 4, tam + 4); if (!m.m) return 0; float k = tam / 240.f, e = esp10 * tam / 240.f; const i16* t = IC_TRACOS[ic];
    float ax = 1e9f, ay = 1e9f, bx = -1e9f, by = -1e9f;
    for (int i = 0; t[i] != -1;) { if (t[i] == -2) { float cx = t[i + 1], cy = t[i + 2], r = t[i + 3]; if (cx - r < ax) ax = cx - r; if (cx + r > bx) bx = cx + r; if (cy - r < ay) ay = cy - r; if (cy + r > by) by = cy + r; i += 4; }
        else for (int q = 0; q < 2; q++, i += 2) { if (t[i] < ax) ax = t[i]; if (t[i] > bx) bx = t[i]; if (t[i + 1] < ay) ay = t[i + 1]; if (t[i + 1] > by) by = t[i + 1]; } }
    float ox = m.w * .5f - (ax + bx) * .5f * k, oy = m.h * .5f - (ay + by) * .5f * k;
    for (int i = 0; t[i] != -1;) { if (t[i] == -2) { anelNaMasc(m, ox + t[i + 1] * k, oy + t[i + 2] * k, t[i + 3] * k, e); i += 4; } else { tracoNaMasc(m, ox + t[i] * k, oy + t[i + 1] * k, ox + t[i + 2] * k, oy + t[i + 3] * k, e); i += 4; } }
    icones[nIcone] = IconePronto{ic, tam, esp10, (int)((bx - ax) * k + e + .99f), m}; return &icones[nIcone++].m;
}
static int iconeLarg(int ic, int tam, int esp10 = 22) { if (!icone(ic, tam, esp10)) return tam; for (int i = 0; i < nIcone; i++) if (icones[i].ic == ic && icones[i].tam == tam && icones[i].esp == esp10) return icones[i].larg; return tam; }   // só a tinta
static void drawIcone(int ic, int cx, int cy, int tam, Col c, int esp10 = 22) { if (const Masc* m = icone(ic, tam, esp10)) drawMasc(*m, cx - m->w / 2, cy - m->h / 2, c); }

// ---------------------------------------------------------------- marca: o L que termina num ponto de luz
// viewBox do modelo: 16 6 75 83. nasce: 0 a 1, quanto do L já apareceu (a partir do ponto).
static void marcaPinta(Masc& l, Masc& p, float k, float nasce) {
    // caminho: (49,78) (48,78) arco r21 até (27,57) e sobe até (27,17)
    float pts[40][2]; int n = 0; pts[n][0] = 49; pts[n++][1] = 78; for (int i = 0; i <= 24; i++) { float a = i / 24.f * 1.5707963f, s = a - a * a * a / 6 + a * a * a * a * a / 120 - a * a * a * a * a * a * a / 5040, c = fsqrt(1 - s * s > 0 ? 1 - s * s : 0); pts[n][0] = 48 - 21 * s; pts[n++][1] = 57 + 21 * c; } pts[n][0] = 27; pts[n++][1] = 17;
    float tot = 0; for (int i = 1; i < n; i++) { float dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1]; tot += fsqrt(dx * dx + dy * dy); }
    float falta = tot * nasce; for (int i = 1; i < n && falta > 0; i++) { float dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], d = fsqrt(dx * dx + dy * dy), t = d > 0 ? falta / d : 1; if (t > 1) t = 1;
        tracoNaMasc(l, (pts[i - 1][0] - 16) * k, (pts[i - 1][1] - 6) * k, (pts[i - 1][0] + dx * t - 16) * k, (pts[i - 1][1] + dy * t - 6) * k, 22 * k); falta -= d; }
    if (p.m) tracoNaMasc(p, (80 - 16) * k, (78 - 6) * k, (80 - 16) * k + .01f, (78 - 6) * k, 22 * k);
}
struct Marca2 { int alt; Masc l, p; }; static Marca2 marcas2[4]; static int nMarca2 = 0;
static void drawMarca(int x, int y, int alt) {
    Marca2* q = 0; for (int i = 0; i < nMarca2; i++) if (marcas2[i].alt == alt) q = &marcas2[i];
    if (!q) { if (nMarca2 >= 4) return; q = &marcas2[nMarca2++]; q->alt = alt; float k = alt / 83.f; int w = (int)(75 * k + 1.5f); q->l = mascNova(w, alt + 1); q->p = mascNova(w, alt + 1); if (q->l.m && q->p.m) marcaPinta(q->l, q->p, k, 1); }
    drawMasc(q->l, x, y, T->brasa); drawMasc(q->p, x, y, T->ponto);
}

// ---------------------------------------------------------------- dicas de botões
enum { B_X, B_BOLA, B_QUAD, B_TRI, B_L1, B_R1, B_L2, B_R2, B_OPT, B_DIR, B_L1R1, B_L2R2 };
static Col corBotao(int b) { return b == B_X ? T->x : b == B_BOLA ? T->bola : b == B_QUAD ? T->quadrado : b == B_TRI ? T->triangulo : T->texto; }
static int simboloW(int b) { if (b <= B_TRI || b == B_DIR) return 36; if (b == B_L1R1 || b == B_L2R2) return 2 * 52 + 6; if (b == B_OPT) return 36; return 52; }
static void pilulaTecla(int x, int cy, const char* t, Col fundo) { fillRound(x, cy - 18, 52, 36, 18, fundo); drawTextC(LF_S24, x + 26, textYCenter(LF_S24, cy - 18, 36), t, T->texto); marcaControle(x, cy - 18, 52, 36, t); }
static int simbolo(int x, int cy, int b, Col fundo) {
    static const char* const N[] = {"L1", "R1", "L2", "R2"};
    if (b <= B_TRI) { fillRound(x, cy - 18, 36, 36, 18, fundo); drawIcone(b == B_X ? IC_X : b == B_BOLA ? IC_BOLA : b == B_QUAD ? IC_QUADRADO : IC_TRIANGULO, x + 18, cy, 20, corBotao(b), 32); }
    else if (b <= B_R2) pilulaTecla(x, cy, N[b - B_L1], fundo);
    else if (b == B_OPT) { fillRound(x, cy - 18, 36, 36, 18, fundo); drawIcone(IC_MENU, x + 18, cy, 20, T->texto, 26); }
    else if (b == B_L1R1 || b == B_L2R2) { pilulaTecla(x, cy, b == B_L1R1 ? "L1" : "L2", fundo); pilulaTecla(x + 58, cy, b == B_L1R1 ? "R1" : "R2", fundo); }
    else if (b == B_DIR) { fillRound(x, cy - 18, 36, 36, 18, fundo); drawIcone(IC_DIRECIONAL, x + 18, cy, 24, T->texto, 22); }
    return x + simboloW(b);
}
struct Dica { int b; const char* t; };
static Dica dicaLista[10]; static int nDica = 0;
static void dicasLimpa() { nDica = 0; }
static void dica(int b, const char* t) { if (nDica < 10 && t && *t) dicaLista[nDica++] = Dica{b, t}; }
// Escreve as dicas em uma linha; se não couber, aperta o espaço entre elas e depois deixa as últimas de fora.
static int dicasDesenha(int x, int limite, int cy = DICA_CY, Col fundo = {0, 0, 0, 0}) {
    if (!fundo.a) fundo = T->dica; int esp = 36, tot;
    for (;;) { tot = 0; for (int i = 0; i < nDica; i++) tot += simboloW(dicaLista[i].b) + 10 + textW(LF_R24, dicaLista[i].t) + (i ? esp : 0); if (x + tot <= limite) break; if (esp > 20) esp -= 4; else if (nDica > 1) nDica--; else break; }
    for (int i = 0; i < nDica; i++) { x = simbolo(x, cy, dicaLista[i].b, fundo) + 10; x = drawText(LF_R24, x, textYCenter(LF_R24, cy - 18, 36), dicaLista[i].t, T->apoio) + esp; }
    return x;
}

// ---------------------------------------------------------------- foco, botões e linhas
// Contorno aceso do que está em foco (4 px, 3 de folga).
static void contorno(int x, int y, int w, int h, int r, int alfa = 255) { strokeRound(x - 7, y - 7, w + 14, h + 14, imin(r + 7, (h + 14) / 2), 4, withA(T->luz, alfa)); }
enum { BT_NORMAL, BT_LIGADO, BT_PRINCIPAL, BT_CHAPA, BT_TEXTO };   // TEXTO: sem fundo (item solto de uma fileira)
static int botaoW(const char* t, int fonte = LF_M24, int pad = 24, int simb = -1, int ic = -1) { return textW(fonte, t) + 2 * pad + (simb >= 0 ? simboloW(simb) + 2 : 0) + (ic >= 0 ? 36 : 0); }
// Botão em pílula. Texto (e símbolo) no centro, medido pela letra maiúscula. Devolve a largura.
static int botao(int x, int y, int h, const char* t, int tipo, bool foco, int w = 0, int simb = -1, int ic = -1, int pad = 24) {
    int f = tipo == BT_TEXTO || tipo == BT_NORMAL ? LF_R24 : LF_M24; if (!w) w = botaoW(t, LF_M24, pad, simb, ic);
    Col fundo = tipo == BT_PRINCIPAL ? T->brasa : tipo == BT_LIGADO ? T->dica : T->claro && tipo == BT_CHAPA ? T->dica : T->chapa, letra = tipo == BT_PRINCIPAL ? T->sobreBrasa : tipo == BT_TEXTO ? T->apoio : T->texto;
    if (foco && tipo == BT_TEXTO) letra = T->texto;
    if (tipo != BT_TEXTO) fillRound(x, y, w, h, h / 2, fundo);
    int il = ic >= 0 ? iconeLarg(ic, 26) : 0, extra = (simb >= 0 ? simboloW(simb) + 10 : 0) + (ic >= 0 ? il + 10 : 0), tw = textW(f, t), maxT = w - 2 * imin(pad, 16) - extra; if (tw > maxT) tw = maxT;
    int cx = x + (w - tw - extra) / 2;
    if (simb >= 0) cx = simbolo(cx, y + h / 2, simb, tipo == BT_PRINCIPAL ? withA(T->carvao, T->claro ? 235 : 220) : T->claro ? T->carvao : T->linha) + 10;
    if (ic >= 0) { drawIcone(ic, cx + il / 2, y + h / 2, 26, letra); cx += il + 10; }
    const char* s = ellipsize(f, t, -1, maxT); if (extra) drawText(f, cx, textYCenter(f, y, h), s, letra); else drawTextC(f, x + w / 2, textYCenter(f, y, h), s, letra);
    marcaControle(x, y, w, h, t); if (foco) contorno(x, y, w, h, h / 2);
    return w;
}
// Fileira de botões que rola para manter um deles à vista (consoles). Devolve quantos couberam.
struct ItemFila { const char* t; int w; };
static int filaRola(const ItemFila* it, int n, int alvo, int larg, int esp, int& prim) {
    auto cabe = [&](int a) { int x = a > 0 ? 44 : 0; int k = a; for (; k < n; k++) { int w = it[k].w + (k > a ? esp : 0), fim = k < n - 1 ? 44 : 0; if (x + w + fim > larg && k > a) break; x += w; } return k - a; };
    if (prim < 0 || prim >= n) prim = 0; if (alvo < prim) prim = alvo; while (prim < alvo && alvo >= prim + cabe(prim)) prim++;
    while (prim > 0 && prim - 1 + cabe(prim - 1) >= n) prim--;   // sobrou espaço no fim: mostra mais do começo
    return cabe(prim);
}
// Barra com andamento.
static void barra(int x, int y, int w, int h, float p, Col c) { fillRound(x, y, w, h, h / 2, T->linha); int f = (int)(w * fclamp(p, 0, 1) + .5f); if (f > 0) { Corte o = clipSet(x, y, f, h); fillRound(x, y, imax(f, h), h, h / 2, c); clipVolta(o); } }
// Indicador de rolagem na lateral. pos e total em linhas (pos pode estar no meio do caminho).
static void rolagem(int x, int y, int h, float pos, int visiveis, int total) { if (total <= visiveis) return; fillRound(x, y, 6, h, 3, withA(T->linha, 160)); int k = imax(40, h * visiveis / total); fillRound(x, y + (int)((h - k) * fclamp(pos / (total - visiveis), 0, 1)), 6, k, 3, T->apoio); }

// ---------------------------------------------------------------- janelas (uma só peça para todas)
struct Jan { int x, y, w, h, cx, cw, cy; };                        // cx/cw/cy: onde o conteúdo começa
// titulo nulo = janela sem título. entra = 0..1 (animação).
static Jan janela(int w, int h, const char* titulo, const char* sub, float entra) {
    if (w > SW - 48) w = SW - 48; Jan j; j.w = w; j.h = h; j.x = (SW - w) / 2; j.y = imax(24, (CORPO_FIM + 30 - h) / 2);
    CAMADA_NOVA(); int a0 = gAlfa; gAlfa = (int)(a0 * entra); Col veu = T->claro ? withA(T->texto, 110) : withA(C_PRETO, 170); fillRect(0, 0, SW, SH, veu); CAMADA_NOVA();
    gDy = (int)((1 - entra) * 18); fillRound(j.x, j.y, w, h, 28, T->chapa); if (T->claro) strokeRound(j.x, j.y, w, h, 28, 1, T->linha);
    j.cx = j.x + 56; j.cw = w - 112; j.cy = j.y + 44;
    if (titulo) { drawTextFit(LF_L40, j.cx, j.cy, titulo, T->texto, j.cw); j.cy += 62; }
    if (sub && *sub) j.cy += wrapText(LF_R24, j.cx, j.cy, sub, T->apoio, j.cw, 34, 3, true) * 34 + 14;
    return j;
}
static void janelaFim() { gAlfa = 255; gDy = 0; }
// Dicas de uma janela: dentro dela, na última linha.
static void janelaDicas(const Jan& j) { dicasDesenha(j.cx, j.cx + j.cw, j.y + j.h - 46, T->claro ? T->dica : T->chapa2); }
// Linha de lista: nome à esquerda, valor à direita. Devolve o x onde o valor começa.
static int linhaLista(int x, int y, int w, int h, const char* nome, const char* valor, bool foco, int recuo = 0, Col corV = {0, 0, 0, 0}, bool setas = false, Col fundo = {0, 0, 0, 0}) {
    fillRound(x, y, w, h, imin(20, h / 2), foco ? T->chapa2 : fundo.a ? fundo : T->chapa); int nx = x + 32 + recuo, dir = x + w - 32, vx = dir, nw = textW(LF_M28, nome);
    if (valor && *valor) {
        int s = setas ? 34 : 0, max = imax(w / 4, dir - nx - nw - 40 - 2 * s), vw = imin(textW(LF_R24, valor), max); vx = dir - vw - 2 * s;
        if (setas) { drawIcone(IC_ESQ, vx + 12, y + h / 2, 24, T->apoio, 26); drawIcone(IC_DIR, dir - 12, y + h / 2, 24, T->apoio, 26); }
        drawTextFit(LF_R24, vx + s, textYCenter(LF_R24, y, h), valor, corV.a ? corV : foco ? T->texto : T->apoio, vw);
    }
    drawTextFit(LF_M28, nx, textYCenter(LF_M28, y, h), nome, T->texto, vx - nx - (vx < dir ? 24 : 0)); marcaLinha(x, y, w, h, nome);
    if (foco) strokeRound(x - 4, y - 4, w + 8, h + 8, imin(24, h / 2 + 4), 4, T->luz);
    return vx;
}
// Ação grande dentro de uma janela (uma embaixo da outra ou lado a lado).
static void acaoJanela(int x, int y, int w, int h, const char* t, bool foco, bool perigo = false) {
    fillRound(x, y, w, h, h / 2, foco ? T->brasa : T->claro ? T->dica : T->chapa2); drawTextFitC(LF_M28, x + w / 2, textYCenter(LF_M28, y, h), t, foco ? T->sobreBrasa : perigo ? T->erro : T->texto, w - 48);
    marcaControle(x, y, w, h, t); if (foco) contorno(x, y, w, h, h / 2);
}

// ---------------------------------------------------------------- teclado (busca, mensagem e senha do Wi-Fi)
struct Tecla5 { const char* t; int col0, col1, simb; bool principal; };   // última fileira
static const int TEC_W = 84, TEC_H = 60, TEC_G = 8;
static int tecladoLarg() { return 10 * TEC_W + 9 * TEC_G; }
static void tecladoDesenha(int x, int y, const char* const* fileiras, const Tecla5* ult, int nUlt, int lin, int col) {
    for (int r = 0; r < 5; r++, y += TEC_H + TEC_G) for (int k = 0; k < (r < 4 ? 10 : nUlt); k++) {
        int c0 = r < 4 ? k : ult[k].col0, c1 = r < 4 ? k + 1 : ult[k].col1, kx = x + c0 * (TEC_W + TEC_G), kw = (c1 - c0) * (TEC_W + TEC_G) - TEC_G; bool foco = lin == r && (r < 4 ? col == k : col >= c0 && col < c1);
        fillRound(kx, y, kw, TEC_H, 14, foco ? T->brasa : T->claro ? T->dica : T->chapa2); Col c = foco ? T->sobreBrasa : T->texto; char s[2] = {r < 4 ? fileiras[r][k] : (char)0, 0}; const char* t = r < 4 ? s : ult[k].t;
        if (r < 4) drawTextC(LF_M28, kx + kw / 2, textYCenter(LF_M28, y, TEC_H), t, c);
        else { int tw = textW(LF_M24, t), sw = ult[k].simb >= 0 ? simboloW(ult[k].simb) + 10 : 0, tx = kx + (kw - tw - sw) / 2; if (sw) tx = simbolo(tx, y + TEC_H / 2, ult[k].simb, foco ? withA(T->carvao, 225) : T->carvao) + 10; drawText(LF_M24, tx, textYCenter(LF_M24, y, TEC_H), t, c); }
        marcaControle(kx, y, kw, TEC_H, t); if (foco) strokeRound(kx - 3, y - 3, kw + 6, TEC_H + 6, 17, 3, T->luz);
    }
}
// Campo de texto com cursor: mostra sempre o fim do que foi escrito.
static void campo(int x, int y, int w, int h, const char* v, const char* vazio, bool cursor, int dirLivre = 0) {
    fillRound(x, y, w, h, h / 2, T->carvao); if (T->claro) strokeRound(x, y, w, h, h / 2, 1, T->linha); int tx = x + 32, max = w - 64 - dirLivre - 8;
    if (v && *v) { while (*v && textW(LF_M28, v) > max) { v++; while ((*v & 0xC0) == 0x80) v++; } tx = drawText(LF_M28, tx, textYCenter(LF_M28, y, h), v, T->texto); } else drawTextFit(LF_R24, tx + 8, textYCenter(LF_R24, y, h), vazio, T->apoio, max - 8);
    if (cursor) fillRect(tx + 2, y + h / 2 - 17, 3, 34, T->luz);
}

// ---------------------------------------------------------------- capas prontas no tamanho exato (guardadas até um limite)
// Quem desenha pede arteDe(jogo, largura, altura). Se ainda não existe, o pedido vai para a thread de capas do app
// (lume_art_want / lume_art_done) e enquanto isso entra a miniatura esticada. Assim nenhum quadro para para reduzir imagem.
enum { ARTE_N = 160, ARTE_PED = 64 };
#ifndef LUME_ARTE_BYTES
#define LUME_ARTE_BYTES (24u << 20)     // 24 MB: estante (9 capas de 360x480 e 266x355) e a grade toda
#endif
struct Arte { int g, uso; u32 ger; Img im; };
static Arte artes[ARTE_N]; static size_t arteBytes = 0; static int quadroN = 0;
struct PedArte { int g, w, h, uso; bool foi; u32 ger; }; static PedArte pedArte[ARTE_PED]; static int nPedArte = 0; static bool arteFora = false;   // arteFora: o app tem a thread
static void arteSolta(Arte& a) { arteBytes -= (size_t)a.im.w * a.im.h * 4; imgFree(a.im); a.g = -1; }
static void arteEsquece(int g) { for (int i = 0; i < ARTE_N; i++) if (artes[i].im.px && artes[i].g == g) arteSolta(artes[i]); }
static void arteLimpa() { for (int i = 0; i < ARTE_N; i++) if (artes[i].im.px) arteSolta(artes[i]); nPedArte = 0; }
static void arteGuarda(int g, u32 ger, Img im) {
    size_t n = (size_t)im.w * im.h * 4; int livre = -1;
    for (;;) {      // sai a usada há mais tempo; a do quadro atual nunca sai
        int velha = -1; livre = -1; for (int i = 0; i < ARTE_N; i++) { if (!artes[i].im.px) { livre = i; continue; } if (artes[i].uso < quadroN - 1 && (velha < 0 || artes[i].uso < artes[velha].uso)) velha = i; }
        if (livre >= 0 && arteBytes + n <= LUME_ARTE_BYTES) break; if (velha < 0) { if (livre < 0 || arteBytes + n > LUME_ARTE_BYTES * 5 / 4) { imgFree(im); return; } break; } arteSolta(artes[velha]);
    }
    artes[livre] = Arte{g, quadroN, ger, im}; arteBytes += n;
}
static const Img* arteAcha(int g, u32 ger, int w, int h) {
    if (!ger) return 0;
    for (int i = 0; i < ARTE_N; i++) if (artes[i].im.px && artes[i].g == g && artes[i].im.w == w && artes[i].im.h == h) { if (artes[i].ger != ger) { arteSolta(artes[i]); return 0; } artes[i].uso = quadroN; return &artes[i].im; }
    return 0;
}
static void artePede(int g, u32 ger, int w, int h) {
    int velho = -1; for (int i = 0; i < nPedArte; i++) { if (pedArte[i].g == g && pedArte[i].w == w && pedArte[i].h == h && pedArte[i].ger == ger) { pedArte[i].uso = quadroN; return; } if (!pedArte[i].foi && (velho < 0 || pedArte[i].uso < pedArte[velho].uso)) velho = i; }
    if (nPedArte < ARTE_PED) velho = nPedArte++; else if (velho < 0) return;
    pedArte[velho] = PedArte{g, w, h, quadroN, false, ger};
}
