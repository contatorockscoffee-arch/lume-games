// Telas do Lume no PS4 e no Bartop: só desenho, com as peças de lume_pecas.h. As janelas ficam em lume_janelas.h e
// quem responde aos botões é lume_controle.h. Cada tela grava o quadro inteiro; o motor refaz só o que mudou.
#pragma once
static int subidaMs = 100000;       // tempo desde que as capas começaram a subir, no fim da abertura

// ---------------------------------------------------------------- movimento
static Mola estante = {0, 0}, rolaGrade = {0, 0}, rolaCon = {0, 0}, rolaDl = {0, 0}, rolaAj = {0, 0};
static float rolaConAlvo = 0, rolaDlAlvo = 0, rolaAjAlvo = 0;
static Anim entraA = {1, 1, 1, 0, 0}, focoA = {1, 1, 1, 0, 0}, textoA = {1, 1, 1, 0, 0}, pilX = {0, 0, 0, 0, 0}, pilW = {0, 0, 0, 0, 0},
            janA = {0, 0, 0, 0, 0}, brilhoA = {1, 1, 1, 0, 0}, tomA = {1, 1, 1, 0, 0}, gavetaA = {0, 0, 0, 0, 0};
static float tomDe[3], tomPara[3], tomAgora[3]; static bool tomTem = false;
static int focoAntes = -1, janQual = 0;
static int nivel = 0;        // economia automática: 0 tudo; 1 símbolos parados; 2 sem reflexos nem brilho corrido; 3 sem troca gradual de cor
static int relogio = -1;     // minutos desde a meia-noite (lume_set_clock); -1 = sem relógio
static bool estanteOn() { return tab == TAB_JOGOS && settingVal("vista") == 0; }

// ---------------------------------------------------------------- símbolos no fundo
// forma (0 X, 1 círculo, 2 quadrado, 3 triângulo), x e y em %, tamanho, perto
static const int SIMB[12][5] = {{3, 3, 20, 120, 1}, {0, 13, 74, 150, 1}, {1, 27, 11, 84, 0}, {2, 30, 90, 64, 0}, {0, 47, 15, 58, 0}, {3, 64, 82, 92, 0},
                                {2, 70, 12, 124, 1}, {1, 79, 73, 170, 1}, {0, 90, 24, 96, 0}, {3, 94, 60, 66, 0}, {2, 4, 50, 60, 0}, {1, 44, 93, 50, 0}};
static Masc simbM[12]; static int simbX[12], simbY[12], simbVez = 0, simbMs = 0; static bool simbPronto = false; static Mola paralaxe = {0, 0};
static float seno(float a) {
    a -= (float)(int)(a / 6.2831853f) * 6.2831853f; if (a > 3.1415927f) a -= 6.2831853f; if (a < -3.1415927f) a += 6.2831853f;
    float s = 1.2732395f * a - .4052847f * a * fabs_(a); return .225f * (s * fabs_(s) - s) + s;
}
static void simbPinta(int i) {
    const int* s = SIMB[i]; int lado = s[3] * 5 / 4 + 6; Masc& m = simbM[i];
    if (!m.m) { m = mascNova(lado, lado); if (!m.m) return; } else { mzero(m.m, (size_t)m.w * m.h); m.id = serieNova(); }
    float per = 11 + (i % 5) * 2.3f, t = (nowMs / 1000.f + i * 3.7f) / per; int volta = (int)t; float f = t - volta; if (volta & 1) f = 1 - f; f = f * f * (3 - 2 * f);
    float ang = (i & 1 ? -14 + 30 * f : 10 - 28 * f) * .01745329f, c = seno(ang + 1.5707963f), sn = seno(ang), k = s[3] / 24.f, o = lado * .5f, e = (s[4] ? 1.5f : 2.f) * k;
    auto tr = [&](float ax, float ay, float bx, float by) {
        ax -= 12; ay -= 12; bx -= 12; by -= 12;
        tracoNaMasc(m, o + (ax * c - ay * sn) * k, o + (ax * sn + ay * c) * k, o + (bx * c - by * sn) * k, o + (bx * sn + by * c) * k, e);
    };
    if (s[0] == 0) { tr(5, 5, 19, 19); tr(19, 5, 5, 19); }
    else if (s[0] == 1) anelNaMasc(m, o, o, 8 * k, e);
    else if (s[0] == 2) { tr(5, 5, 19, 5); tr(19, 5, 19, 19); tr(19, 19, 5, 19); tr(5, 19, 5, 5); }
    else { tr(12, 4, 21, 19); tr(21, 19, 3, 19); tr(3, 19, 12, 4); }
    simbX[i] = fround(s[1] * SW / 100.f + (i & 1 ? 34 : -34) * f) + (s[3] - lado) / 2; simbY[i] = fround(s[2] * SH / 100.f + 46 - 92 * f) + (s[3] - lado) / 2;
}
static void desenhaFundo() {
    float t[3] = {tomAgora[0], tomAgora[1], tomAgora[2]}; if (!tomTem) { t[0] = T->tom.r; t[1] = T->tom.g; t[2] = T->tom.b; }
    drawFundo(t, tomA.t >= tomA.dur); if (!settingVal("fundo")) return;
    if (!simbPronto) { for (int i = 0; i < 12; i++) simbPinta(i); simbPronto = true; }
    float forca = (estanteOn() ? 1.f : .3f) * T->simbolo / 256.f;
    for (int i = 0; i < 12; i++) {
        Col c = corBotao(SIMB[i][0] == 0 ? B_X : SIMB[i][0] == 1 ? B_BOLA : SIMB[i][0] == 2 ? B_QUAD : B_TRI);
        drawMasc(simbM[i], simbX[i] + fround(paralaxe.p * (SIMB[i][4] ? -24 : -10)), simbY[i], withA(c, (int)((SIMB[i][4] ? 51 : 31) * forca)));
    }
}

// ---------------------------------------------------------------- capas
static int arteFeitas = 0;      // sem a thread do app (testes), o próprio quadro prepara algumas
static void semCapa(const Game& g, int x, int y, int w, int h, int r, int alfa, int sombra, int larg) {
    Col c = lerpC(lerpC(plColor(g.plat), T->claro ? T->chapa : T->carvao, T->claro ? .72f : .62f), T->sombraCapa, sombra / 255.f), t = withA(T->texto, alfa * (255 - sombra) / 255);
    fillRound(x, y, w, h, r, withA(c, alfa));
    if (x < 0 || x + w > SW) return;       // cortada pela beira da tela: sem nome pela metade
    if (larg < 120) { drawIcone(IC_CONTROLE, x + w / 2, y + h / 2, imin(40, w / 2), t); return; }
    bool gr = larg > 300; int f = gr ? LF_L40 : LF_M24, lh = gr ? 50 : 32, max = gr ? 6 : 4, tw = w - (gr ? 56 : 28), n = wrapText(f, 0, 0, g.title, t, tw, lh, max, false);
    wrapText(f, x + w / 2, y + (h - n * lh) / 2, g.title, t, tw, lh, max, true, 1);
}
// Capa no tamanho pedido: a cópia pronta, ou a mais próxima que existir (esticada) enquanto a certa não chega.
static const Img* capaPara(int i, int w, int h, bool pede) {
    const Game& g = games[i]; if (const Img* a = arteAcha(i, g.capaGer, w, h)) return a;
    if (pede && g.capaGer && g.full.px) {
        if (arteFora) artePede(i, g.capaGer, w, h);
        else if (arteFeitas < 3) { arteFeitas++; arteGuarda(i, g.capaGer, resample(g.full, w, h)); if (const Img* a = arteAcha(i, g.capaGer, w, h)) return a; }
        else faltaArte = true;
    }
    Arte* m = 0;
    if (g.capaGer) for (int k = 0; k < ARTE_N; k++) { Arte& a = artes[k]; if (a.im.px && a.g == i && a.ger == g.capaGer && (!m || iabs(a.im.w - w) < iabs(m->im.w - w))) m = &a; }
    if (m) { m->uso = quadroN; return &m->im; }
    return g.full.px ? &g.full : 0;
}
static void desenhaCapa(int i, int x, int y, int w, int h, int r, int alfa, int sombra, bool parada, int larg) {
    if (const Img* im = capaPara(i, w, h, parada)) drawImgEsc(*im, x, y, w, h, r, alfa, sombra); else semCapa(games[i], x, y, w, h, r, alfa, sombra, larg);
}
static void seloEstado(int i, int dir, int y) {   // na capa: baixando, baixado, pausado ou com erro
    int q = queueFind(i); if (q < 0) return; int s = queue[q].state;
    int ic = s == LUME_DL_DONE || s == LUME_DL_INSTALLED ? IC_CERTO : s == LUME_DL_FAILED ? IC_ALERTA : s == LUME_DL_PAUSED ? IC_PAUSA : s == LUME_DL_DELETED ? -1 : IC_BAIXAR; if (ic < 0) return;
    fillRound(dir - 48, y + 8, 40, 40, 20, withA(T->carvao, 235)); drawIcone(ic, dir - 28, y + 28, 24, ic == IC_CERTO ? T->ok : ic == IC_ALERTA ? T->erro : T->luz, 26);
}
static void infoJogo(SB& t, int i) {   // "Super Nintendo  •  1994  •  2 MB"
    const Game& g = games[i]; t.clear(); t.s(PL_NAME[g.plat]); if (g.year > 0) t.s("  •  ").i(g.year);
    if (g.sizeMB > 0 || ((g.rom || g.romDl) && g.sizeKB > 0)) { t.s("  •  "); fmtGameSize(t, g); }
    if (isNetGame(g)) t.s("  •  Na rede");
}
static void contaTxt(SB& t, int n) { if (n >= 1000) { t.i(n / 1000).s("."); int r = n % 1000; if (r < 100) t.s("0"); if (r < 10) t.s("0"); t.i(r); } else t.i(n); }
static void contaJogos(SB& t, int n) { contaTxt(t, n); t.s(n == 1 ? " jogo" : " jogos"); }

// ---------------------------------------------------------------- topo: marca, abas, relógio e avatar
static const int AV_PICK = 128;
static Img avArt[LUME_AVATAR_MAX], avTopo = {0, 0, 0, 0, false}; static int avTopoDe = -2;
static int profAvatar = -1, avSel = 0; static bool profLinked = false, avOn = false; static char profNick[48] = "";
static const char* const AV_NAME[LUME_AVATAR_MAX] = {"Controle", "Fliperama", "Estrela", "Robô", "Gato", "Raposa", "Fantasma", "Alien",
    "Foguete", "Planeta", "Lua", "Raio", "Coroa", "Polvo", "Panda", "Cacto"};
static void desenhaAvatar(int x, int cy) {
    const int s = 48; int a = profLinked ? profAvatar : -1;
    if (a >= 0 && a < LUME_AVATAR_MAX && avArt[a].px) {
        if (avTopoDe != a) { imgFree(avTopo); avTopo = resample(avArt[a], s, s); avTopoDe = a; }
        drawImg(avTopo, x, cy - s / 2, s / 2); return;
    }
    fillRound(x, cy - s / 2, s, s, s / 2, T->dica); drawIcone(IC_PESSOA, x + s / 2, cy, 26, profLinked ? T->texto : T->apoio);
}
static void desenhaTopo() {
    const int y = 24, h = 64, cy = y + h / 2; bool e = estreita(); int x = MX(), f = e ? LF_M24 : LF_M28, pad = e ? 14 : 22, xs[8], ws[8]; char nome[8][40];
    drawMarca(x, cy - 21, 42); x = drawText(LF_M36, x + 48, textYCenter(LF_M36, y, h), "Lume", T->texto) + (e ? 18 : 40);
    if (emuModo) {   // modo emulador: tela única, sem as outras abas
        const char* m = "Modo emulador"; int w = textW(f, m) + 2 * pad; fillRound(x, cy - 30, w, 60, 30, T->brasa); drawTextC(f, x + w / 2, textYCenter(f, cy - 30, 60), m, T->sobreBrasa);
        desenhaAvatar(SW - MX() - 48, cy); pilW.para = 0; return;
    }
    for (int i = 0; i < NAV_TAB_COUNT; i++) {
        SB t; t.clear(); t.s(TAB_NAME[NAV_TABS[i]]); int q = NAV_TABS[i] == TAB_DOWNLOADS ? queueActive() : 0; if (q) t.s("  ").i(q);
        mcpy(nome[i], t.b, t.n + 1); xs[i] = x; ws[i] = textW(f, nome[i]) + 2 * pad; x += ws[i] + (e ? 0 : 4);
    }
    int p = navTabPos(tab);
    if (pilW.para == 0) { animPoe(pilX, (float)xs[p]); animPoe(pilW, (float)ws[p]); } else { animVai(pilX, (float)xs[p], 220); animVai(pilW, (float)ws[p], 220); }
    fillRound(fround(pilX.v), cy - 30, fround(pilW.v), 60, 30, T->brasa);
    for (int i = 0; i < NAV_TAB_COUNT; i++) { drawTextC(f, xs[i] + ws[i] / 2, textYCenter(f, cy - 30, 60), nome[i], i == p ? T->sobreBrasa : T->apoio); marcaControle(xs[i], cy - 30, ws[i], 60, nome[i]); }
    int dir = SW - MX() - 48; desenhaAvatar(dir, cy); dir -= e ? 12 : 20;
    if (relogio >= 0) {
        char t[6] = {(char)('0' + relogio / 600), (char)('0' + relogio / 60 % 10), ':', (char)('0' + relogio % 60 / 10), (char)('0' + relogio % 10), 0}; int w = textW(f, t);
        if (dir - w > x + 4) { dir -= w; drawText(f, dir, textYCenter(f, y, h), t, T->apoio); dir -= 28; }
    }
    if (syncMode == 2 && syncTotal > 0) {
        SB t; t.clear(); t.s("Capas ").i(syncDone).s(" de ").i(syncTotal); int w = textW(LF_R24, t.b);
        if (dir - w > x + 20) drawText(LF_R24, dir - w, textYCenter(LF_R24, y, h), t.b, T->apoio);
    }
}

// ---------------------------------------------------------------- linha do título e fileira de consoles
static int secFocus = 0, chipPrim = 0;   // secFocus: item em foco na linha do título (seções e, depois, os botões)
static int secCnt[5]; static unsigned secCntGen = 0;
static void ensureSecCounts() {
    if (secCntGen == catGen) return;
    for (int s = 0; s < 5; s++) secCnt[s] = 0;
    for (int i = 0; i < nGames; i++) { const Game& g = games[i]; if (g.rom) continue; if (g.romDl) secCnt[SEC_ROMS]++; else if (g.comp) secCnt[SEC_COMP]++; else if (filtMatch(FILT_HBEMU, g)) secCnt[SEC_HBEMU]++; else secCnt[SEC_GAMES]++; }
    secCntGen = catGen;
}
static int nSecao() { return tab == TAB_HOME ? 2 : 0; }   // 2.6.9: Jogos e ROMs
// Botões da linha do título: Buscar e Filtros; em Emuladores, também Procurar jogos (ler as pastas de novo).
enum { BO_BUSCAR, BO_FILTROS, BO_PROCURAR };
static int nBotao() { return tab == TAB_LIB ? (libLevel ? 3 : 1) : 2; }
static int botaoOp(int i) { return tab == TAB_LIB ? (libLevel ? (i == 0 ? BO_PROCURAR : i - 1) : BO_PROCURAR) : i; }
static const char* botaoNome(int op) { return op == BO_BUSCAR ? "Buscar" : op == BO_FILTROS ? "Filtros" : "Procurar jogos"; }
static int botaoIc(int op) { return op == BO_BUSCAR ? IC_BUSCA : op == BO_FILTROS ? IC_OPCOES : IC_REINICIAR; }
static int botoesLarg() { int w = 0; for (int i = 0; i < nBotao(); i++) w += botaoW(botaoNome(botaoOp(i)), LF_M24, 24, -1, IC_BUSCA) + 14; return w; }
static void desenhaBotoes(int y, int foco) {
    int x = SW - MX() - botoesLarg() + 14;
    for (int i = 0; i < nBotao(); i++) {
        int op = botaoOp(i); bool lig = (op == BO_BUSCAR && searchQ[0]) || (op == BO_FILTROS && (sortMode || (tipoN() && tipoSel > 0)));
        x += botao(x, y, 56, botaoNome(op), lig ? BT_LIGADO : BT_CHAPA, foco == i, 0, -1, botaoIc(op)) + 14;
    }
}
static int chipN() { return tab == TAB_HOME ? storeChipCount() : tab == TAB_JOGOS ? NFILTER : tab == TAB_ROMS || (tab == TAB_LIB && libLevel) ? NFILTER - 1 : 0; }
static int chipSel() { return tab == TAB_HOME ? storeChipSel() : tab == TAB_JOGOS ? filterSel : imax(0, filterSel - 1); }
static void chipNome(int i, char out[72]) {
    SB t; t.clear(); int f = tab == TAB_JOGOS ? i : i + 1;
    if (tab == TAB_HOME) t.s(storeChipName(i));
    else { t.s(filtName(f)); int p = filt[f]; if (f > 0 && p >= PL_RETRO0) { int s = sysOfPlat(p), q = tab == TAB_ROMS ? lojaCount[s] : sysCount[s]; if (q > 0) t.s("  ").i(q); } }
    int n = imin(t.n, 71); mcpy(out, t.b, n); out[n] = 0;
}
static void desenhaChips(int x, int y, int larg, bool foco) {
    int n = chipN(), cur = chipSel(); if (n <= 0) return;
    static ItemFila it[PL_COUNT + 16]; static char nm[PL_COUNT + 16][72];
    for (int i = 0; i < n; i++) { chipNome(i, nm[i]); it[i].t = nm[i]; it[i].w = textW(LF_M24, nm[i]) + 44; }
    int k = filaRola(it, n, iclamp(foco ? rowSel : cur, 0, n - 1), larg, 6, chipPrim);
    if (chipPrim > 0) { drawIcone(IC_ESQ, x + 18, y + 26, 26, T->apoio); x += 44; }
    for (int i = chipPrim; i < chipPrim + k; i++) {
        bool on = i == cur, f = foco && rowSel == i; if (on) fillRound(x, y, it[i].w, 52, 26, T->texto);
        drawTextC(on ? LF_M24 : LF_R24, x + it[i].w / 2, textYCenter(LF_M24, y, 52), it[i].t, on ? T->carvao : f ? T->texto : T->apoio);
        marcaControle(x, y, it[i].w, 52, it[i].t); if (f) contorno(x, y, it[i].w, 52, 26); x += it[i].w + 6;
    }
    if (chipPrim + k < n) drawIcone(IC_DIR, x + 20, y + 26, 26, T->apoio);
}
static void desenhaTitulo(const char* titulo) {
    const int y = 120; bool foco = zone == Z_SECTION; int x = MX(), lim = SW - MX() - botoesLarg() - 10;
    if (tab == TAB_HOME) {       // PS4: as duas seções da Loja (2.6.9)
        static const char* const N[2] = {"Jogos", "ROMs"}; int w[2], tot = 8;
        x = drawText(LF_L64, x, textYCenter(LF_L64, y, 56), titulo, T->texto) + 36; for (int i = 0; i < 2; i++) tot += w[i] = textW(LF_M24, N[i]) + 44;
        fillRound(x, y, tot, 56, 28, T->chapa); int bx = x + 4;
        for (int i = 0; i < 2; i++) {
            bool on = filterSel == i + 1; if (on) fillRound(bx, y + 4, w[i], 48, 24, T->dica);
            drawTextC(on ? LF_M24 : LF_R24, bx + w[i] / 2, textYCenter(LF_M24, y, 56), N[i], on ? T->texto : T->apoio); marcaControle(bx, y + 4, w[i], 48, N[i]);
            if (foco && secFocus == i) contorno(bx, y + 4, w[i], 48, 24); bx += w[i];
        }
        x += tot + 24;
    } else x = drawTextFit(LF_L64, x, textYCenter(LF_L64, y, 56), titulo, T->texto, lim - x) + 28;
    SB t; t.clear();
    if (tab == TAB_LIB && !libLevel) { int tot = 0; for (int s = 0; s < nSys; s++) if (SYS_CORE[s]) tot += sysCount[s]; contaJogos(t, tot); }
    else if (!esperaJogos()) { contaJogos(t, nVis); if (searchQ[0]) t.s(" com “").s(searchQ).s("”"); }
    if (lim - x > 110 && t.n) drawTextFit(LF_R24, x, textYCenter(LF_R24, y, 56), t.b, T->apoio, lim - x);
    desenhaBotoes(y, foco ? secFocus - nSecao() : -1);
}

// ---------------------------------------------------------------- telas vazias e de espera
static void telaVazia(int y, int ic, const char* tit, const char* txt, const char* acao = 0) {
    int w = imin(900, LARG()), n = txt ? wrapText(LF_R28, 0, 0, txt, T->apoio, w, 40, 5, false) : 0;
    drawIcone(ic, SW / 2, y + 36, 72, T->apoio, 16); drawTextFitC(LF_L40, SW / 2, y + 100, tit, T->texto, LARG());
    if (txt) wrapText(LF_R28, SW / 2, y + 166, txt, T->apoio, w, 40, 5, true, 1);
    if (acao) { int bw = botaoW(acao, LF_M24, 30, B_X); botao((SW - bw) / 2, y + 190 + n * 40, 60, acao, BT_PRINCIPAL, false, bw, B_X, -1, 30); }
}
static void jogosVazio(int y) {
    SB t; t.clear();
    if (esperaJogos()) { int p = pedindoSys >= 0 && pedindoSys < nSys ? SYS_PL[pedindoSys] : -1; t.s("Abrindo ").s(p >= 0 ? PL_NAME[p] : "os seus jogos").s("…"); telaVazia(y, IC_DISCO, t.b, 0); return; }
    if (searchQ[0]) { telaVazia(y, IC_BUSCA, "Nada com esse nome", "Aperte Quadrado para mudar a busca. Limpar mostra tudo de novo."); return; }
    if (tab == TAB_JOGOS) {
        if (filterSel > 0 && filt[filterSel] == FILT_FAV) telaVazia(y, IC_ESTRELA, "Nenhum favorito ainda", "Escolha um jogo, aperte Triângulo e depois Favoritar.");
        else if (filterSel > 0) telaVazia(y, IC_CONTROLE, "Nada aqui ainda", "O que você baixar pela Loja aparece aqui.");
        else telaVazia(y, IC_CONTROLE, "Nenhum jogo ainda", romHint, "Ir para a Loja");
    }
    else if (tab == TAB_ROMS) telaVazia(y, IC_BAIXAR, "A Loja ainda está vazia", "Os jogos publicados no Lume do computador aparecem aqui sozinhos. Confira se o Bartop está na internet.");
    else if (tab == TAB_LIB) telaVazia(y, IC_CONTROLE, "Nenhum jogo neste console", romHint);
    else if (storeSec() == SEC_COMP) telaVazia(y, IC_BAIXAR, "Nenhum compactado ainda", "Quando houver, o Lume baixa, extrai e deixa o PKG pronto para instalar.");
    else if (storeSec() == SEC_ROMS && NCONS <= 1) telaVazia(y, IC_BAIXAR, "Nenhuma lista de ROMs", "Adicione uma em Ajustes, Listas de ROMs.");
    else if (storeSec() == SEC_GAMES && jogoSel > 0 && jogoSel < NJOGO) { t.s("Ainda não há jogos de ").s(JOGO_NAME[jogoSel]); telaVazia(y, IC_BAIXAR, t.b, "Suba e escolha outro console."); }
    else telaVazia(y, IC_BAIXAR, "Nada por aqui", "Suba e escolha outra seção, ou mude os Filtros.");
}

// ---------------------------------------------------------------- estante
static const int EST_W = 360, EST_H = 480, EST_Y = 224, EST_LW = 266, EST_LH = 355;
static const char* acaoJogo(int i) { int a = primaryAction(i); return a == LUME_ACT_NONE ? "Detalhes" : actionLabel(a, i); }
static void desenhaEstante() {
    bool ft = zone == Z_FILTER; desenhaChips(MX(), 122, LARG() - botoesLarg() - 20, ft && rowSel < chipN()); desenhaBotoes(120, ft ? rowSel - chipN() : -1);
    if (!nVis) { jogosVazio(380); return; }
    int cx = SW / 2, cy = EST_Y + EST_H / 2, meio = iclamp(fround(estante.p), 0, nVis - 1); bool parada = estante.v == 0;
    for (int volta = 4; volta >= 0; volta--) for (int lado = -1; lado <= 1; lado += 2) {      // de fora para o centro
        int i = meio + lado * volta; if ((!volta && lado > 0) || i < 0 || i >= nVis) continue;
        float d = i - estante.p, a = fabs_(d), t = a < 1 ? a : 1, dx = (d < 0 ? -1 : 1) * (t * 340 + (a > 1 ? (a - 1) * 286 : 0)), s = 1 - .26f * t;
        int w = t == 1 ? EST_LW : fround(EST_W * s), h = t == 1 ? EST_LH : fround(EST_H * s), esc = (int)(255 * fclamp(t * .15f + a * .15f, 0, .75f)), x = fround(cx + dx - w * .5f), y = fround(cy + 40 * t - h * .5f);
        if (x >= SW || x + w <= 0) continue;
        int sb = 255; if (subidaMs < 900) { float q = curva((subidaMs - volta * 2 * 45 - (lado > 0 ? 45 : 0)) / 420.f); y += fround(150 * (1 - q)); sb = (int)(255 * fclamp(q * 1.4f, 0, 1)); if (sb < 4) continue; }     // depois da abertura as capas sobem uma a uma
        desenhaCapa(vis[i], x, y, w, h, 18, sb, esc, w == EST_W || w == EST_LW, EST_W);
        if (nivel < 2) if (const Img* im = capaPara(vis[i], w, h, false)) drawReflexo(*im, x, y + h + 8, w, h, 64, 71 * sb / 255, esc);
    }
    if (parada) for (int i = imax(0, meio - 2); i <= imin(nVis - 1, meio + 2); i++) { capaPara(vis[i], EST_W, EST_H, true); capaPara(vis[i], EST_LW, EST_LH, true); }   // as vizinhas já ficam prontas
    // contorno aceso que viaja com a capa do centro
    float d = meio - estante.p, a = fabs_(d), t = a < 1 ? a : 1, s = 1 - .26f * t; int al = (int)(255 * fclamp(1 - a * 2.2f, 0, 1)); if (ft) al /= 3; if (subidaMs < 900) al = (int)(al * fclamp((subidaMs - 410) / 220.f, 0, 1));
    int w = fround(380 * s), h = fround(500 * s), x = fround(cx + (d < 0 ? -1 : 1) * t * 340 - w * .5f), y = fround(cy + 40 * t - h * .5f);
    if (al > 4) {
        if (nivel < 2) glowRound(x, y, w, h, 27, 60, withA(T->brilho, al / 2));
        strokeRound(x, y, w, h, 27, 5, withA(T->luz, al)); if (brilhoA.t < brilhoA.dur && nivel < 2) drawReflexoBorda(x, y, w, h, 27, 5, brilhoA.v, al);
    }
    int g = vis[imin(sel, nVis - 1)], ga = gAlfa; SB inf; infoJogo(inf, g); gAlfa = (int)(gAlfa * textoA.v);
    drawTextFitC(LF_L58, cx, textYCenter(LF_L58, 806, 60), games[g].title, T->texto, LARG());
    int iw = textW(LF_R28, inf.b); if (ehFavorito(g)) drawIcone(IC_ESTRELA, cx - iw / 2 - 28, 890, 28, T->luz, 24);
    drawTextC(LF_R28, cx, textYCenter(LF_R28, 870, 40), inf.b, T->apoio); gAlfa = ga;
    const char* ac = acaoJogo(g); int bw = botaoW(ac, LF_M24, 34, B_X); botao(cx - bw / 2, 922, 64, ac, BT_PRINCIPAL, false, bw, B_X, -1, 34);
}

// ---------------------------------------------------------------- grade (Jogos, Loja e os jogos de um console)
static void desenhaLetras() {
    const int x = MX() - 12, y = 280, p = 23; bool alfa = sortMode <= 1; int atual = nVis ? visLetter[imin(sel, nVis - 1)] : -1;
    for (int l = 0; l < 27; l++) {
        char s[2] = {(char)(l ? 'A' + l - 1 : '#'), 0}; bool tem = letterFirst[l] >= 0 && nVis, on = tem && alfa && l == atual;
        if (on) fillRound(x, y + l * p - 3, 40, p + 6, 14, T->brasa);
        drawTextC(LF_S20, x + 20, textYCenter(LF_S20, y + l * p, p), s, on ? T->sobreBrasa : tem ? T->texto : withA(T->apoio, 90));
    }
}
static const int GRADE_Y0 = 258, GRADE_Y1 = 1012;
static void desenhaGrade(const char* titulo) {
    desenhaTitulo(titulo); desenhaChips(MX(), 196, LARG(), zone == Z_FILTER);
    if (tab == TAB_HOME && !chipN()) drawTextFit(LF_R24, MX(), textYCenter(LF_R24, 196, 52), storeSec() == SEC_COMP ? "Jogos em .zip ou .7z: o Lume baixa, extrai e deixa o PKG pronto para instalar." : storeSec() == SEC_HBEMU ? "Homebrew, emuladores e temas para o seu PS4." : "As listas de ROMs ficam em Ajustes.", T->apoio, LARG());
    if (!nVis) { jogosVazio(400); return; }
    desenhaLetras(); int passo = CH + NOME_H + GAPY, desl = fround(rolaGrade.p * passo), l0 = imax(0, (int)rolaGrade.p - 1);
    Corte o = clipSet(0, GRADE_Y0, SW, GRADE_Y1 - GRADE_Y0);
    for (int volta = 0; volta < 2; volta++) for (int l = l0; GY + l * passo - desl < GRADE_Y1; l++) for (int c = 0; c < COLS; c++) {     // o que está em foco por último, por cima
        int k = l * COLS + c; if (k >= nVis) break; bool foco = k == sel && zone == Z_GRID; if ((volta == 1) != foco) continue;
        float e = foco ? focoA.v : k == focoAntes && zone == Z_GRID ? 1 - focoA.v : 0; int x = GX + c * (CW + GAPX), y = GY + l * passo - desl; if (y + passo <= GRADE_Y0) continue;
        int dw = fround(CW * .05f * e) / 2 * 2, w = CW + dw, h = dw ? w * 4 / 3 : CH, px = x - dw / 2, py = y - (h - CH) / 2;
        if (foco) glowRound(px - 7, py - 7, w + 14, h + 14, 21, 44, withA(T->brilho, (int)(150 * e)));
        desenhaCapa(vis[k], px, py, w, h, 14, 255, 0, !dw || focoA.t >= focoA.dur, CW); if (tab != TAB_LIB) seloEstado(vis[k], px + w, py);
        if (ehFavorito(vis[k])) { fillRound(px + 8, py + 8, 40, 40, 20, withA(T->carvao, 235)); drawIcone(IC_ESTRELA, px + 28, py + 28, 24, T->luz, 24); }
        if (foco) strokeRound(px - 7, py - 7, w + 14, h + 14, 21, 4, withA(T->luz, (int)(255 * e)));
        drawTextFitC(LF_R24, x + CW / 2, y + CH + 14, games[vis[k]].title, foco ? T->texto : T->apoio, CW);
    }
    clipVolta(o); rolagem(SW - MX() + (estreita() ? 24 : 34), GY, GRADE_FIM - GY, rolaGrade.p, ROWS, (nVis + COLS - 1) / COLS);
}
static void desenhaLetraGrande() {      // ao pular com L2/R2
    if (letterFlashMs <= 0 || kbOn) return;
    CAMADA_NOVA(); char s[2] = {(char)(letterFlash ? 'A' + letterFlash - 1 : '#'), 0}; int x = SW / 2 - 100, y = 420, g = gAlfa; gAlfa = imin(255, letterFlashMs * 2);
    fillRound(x, y, 200, 200, 44, withA(T->carvao, 235)); drawTextC(LF_L120, SW / 2, textYCenter(LF_L120, y, 200), s, T->luz); gAlfa = g;
}

// ---------------------------------------------------------------- Emuladores: um cartão por console
static int CON_COLS = 4, CON_W = 400, CON_H = 220; static const int CON_G = 20, CON_Y = 210;
static void conLayout() { bool e = estreita(); CON_COLS = e ? 3 : 5; CON_H = e ? 200 : 196;   // 2.6.3: 4 -> 5 colunas, cards mais baixos
    CON_W = (LARG() - (CON_COLS - 1) * CON_G) / CON_COLS; }
static const int EMU_BAN_H = 92;   // banner "Entrar no modo emulador" no fim da aba Emulador (PS4, fora do modo)
static bool emuBannerVisivel() { return MODO_EMU && !emuModo && tab == TAB_LIB && !libLevel; }
static int conFim() { return emuBannerVisivel() ? CORPO_FIM - EMU_BAN_H - 14 : CORPO_FIM; }
static int conLinhas() { return (conFim() - CON_Y + CON_G) / (CON_H + CON_G); }
static void desenhaEmuBanner() {
    if (!emuBannerVisivel()) return;
    int x = MX(), w = LARG(), y = CORPO_FIM - EMU_BAN_H; bool f = emuBanner;
    fillRound(x, y, w, EMU_BAN_H, 22, f ? T->brasa : T->chapa); if (T->claro && !f) strokeRound(x, y, w, EMU_BAN_H, 22, 1, T->linha);
    drawText(LF_M28, x + 32, textYCenter(LF_M28, y + 6, 40), "Modo emulador", f ? T->sobreBrasa : T->texto);
    drawText(LF_R24, x + 32, textYCenter(LF_R24, y + 46, 34), "Tira a Loja da memória e os jogos rodam mais leves.", f ? T->sobreBrasa : T->apoio);
    const char* b = f ? "Aperte X para entrar" : "Aperte OPTIONS para entrar"; drawText(LF_M24, x + w - 32 - textW(LF_M24, b), textYCenter(LF_M24, y, EMU_BAN_H), b, f ? T->sobreBrasa : T->apoio);   // 2.6.9: OPTIONS entra de qualquer ponto da aba
    if (f) strokeRound(x - 4, y - 4, w + 8, EMU_BAN_H + 8, 26, 4, T->luz);
}
static const Img* conArt(int s, int bw, int bh) {     // foto reduzida para a caixa, guardada pronta
    const Img& o = sysArt[s]; if (!o.px) return 0;
    float k = (float)bw / o.w; if ((float)bh / o.h < k) k = (float)bh / o.h; if (k > 1) k = 1;
    int w = imax(1, fround(o.w * k)), h = imax(1, fround(o.h * k)); if (w == o.w && h == o.h) return &o;
    Img& f = sysArtFit[s]; if (!(f.px && f.w == w && f.h == h)) { imgFree(f); f = resample(o, w, h, false); }
    return f.px ? &f : &o;
}
static void conEstado(SB& t, int s) {
    t.clear(); if (sysCount[s]) contaJogos(t, sysCount[s]);
    if (SYS_AVISO[s][0]) { if (t.n) t.s("  •  "); t.s(SYS_AVISO[s]); } else if (!t.n) t.s("Sem jogos ainda");
}
static void desenhaConsoles() {
    conLayout(); desenhaTitulo("Emuladores"); desenhaEmuBanner(); if (!nCon) { telaVazia(380, IC_CONTROLE, "Nenhum jogo ainda", romHint); return; }
    int passo = CON_H + CON_G, desl = fround(rolaCon.p * passo), fimCon = emuBannerVisivel() ? conFim() + 8 : 1012; Corte o = clipSet(0, CON_Y - 22, SW, fimCon - CON_Y + 22);
    for (int volta = 0; volta < 2; volta++) for (int k = imax(0, (int)rolaCon.p - 1) * CON_COLS; k < nCon; k++) {
        int x = MX() + k % CON_COLS * (CON_W + CON_G), y = CON_Y + k / CON_COLS * passo - desl, s = conList[k]; bool foco = k == conSel && zone == Z_GRID && !emuBanner;
        if (y >= fimCon) break; if (foco != (volta == 1) || y + passo <= CON_Y - 22) continue;
        int ex = foco ? fround(CON_W * .015f * focoA.v) : 0, ah = estreita() ? 92 : 96, ax = x + CON_W / 2, ay = y + 18 + ah / 2, ty = y + 18 + ah;
        fillRound(x - ex, y - ex, CON_W + 2 * ex, CON_H + 2 * ex, 22, foco ? T->chapa2 : T->chapa); if (T->claro) strokeRound(x - ex, y - ex, CON_W + 2 * ex, CON_H + 2 * ex, 22, 1, T->linha);
        if (T->palco.a) { glowRound(ax - 30, ay - 4, 60, 8, 4, 70, T->palco); fillRound(ax - 30, ay - 4, 60, 8, 4, T->palco); }     // luz fraca: faz aparecer os consoles pretos
        if (const Img* im = conArt(s, estreita() ? 220 : 200, ah)) drawImg(*im, ax - im->w / 2, ay - im->h / 2, 0, sysCount[s] ? 255 : 170); else drawTextFitC(LF_L58, ax, textYCenter(LF_L58, y + 18, ah), PL_SHORT[SYS_PL[s]], T->luz, CON_W - 40);
        SB t; conEstado(t, s); drawTextFitC(LF_M28, ax, textYCenter(LF_M28, ty + (estreita() ? 2 : 6), 44), PL_NAME[SYS_PL[s]], T->texto, CON_W - 32);
        drawTextFitC(LF_R24, ax, textYCenter(LF_R24, ty + (estreita() ? 42 : 48), 34), t.b, SYS_AVISO[s][0] ? T->erro : T->apoio, CON_W - 32);
        marcaLinha(x, y, CON_W, CON_H, PL_NAME[SYS_PL[s]]); if (foco) strokeRound(x - ex - 4, y - ex - 4, CON_W + 2 * ex + 8, CON_H + 2 * ex + 8, 26, 4, T->luz);
    }
    clipVolta(o); rolagem(SW - MX() + (estreita() ? 24 : 34), CON_Y, conFim() - CON_Y, rolaCon.p, conLinhas(), (nCon + CON_COLS - 1) / CON_COLS);
}

// ---------------------------------------------------------------- Downloads: lista
// Em andamento (com o que deu erro ou está pausado), Baixados e Histórico. O foco segue o ITEM, não a posição.
static const int DL_H = 132, DL_G = 12, DL_TIT = 52, DL_Y0 = 196; static int dlFoco = -1;
static int dlGrupo(int s) { return s == LUME_DL_INSTALLED || s == LUME_DL_DELETED ? 2 : s == LUME_DL_DONE ? 1 : 0; }
static int dlPeso(int s) { return s == LUME_DL_DOWNLOADING || s == LUME_DL_INSTALLING ? 0 : s == LUME_DL_QUEUED ? 1 : s == LUME_DL_PAUSED ? 2 : 3; }
static int dlOrder(int* out) {
    int n = 0;
    for (int p = 0; p < 4; p++) for (int i = 0; i < nQueue; i++) if (!dlGrupo(queue[i].state) && dlPeso(queue[i].state) == p) out[n++] = i;
    for (int g = 1; g < 3; g++) for (int i = nQueue - 1; i >= 0; i--) if (dlGrupo(queue[i].state) == g) out[n++] = i;
    return n;
}
static int dlAcha(const int* ord, int n) {
    if (n <= 0) { dlFoco = -1; return dlSel = 0; }
    for (int k = 0; k < n; k++) if (queue[ord[k]].game == dlFoco) return dlSel = k;
    dlSel = iclamp(dlSel, 0, n - 1); dlFoco = queue[ord[dlSel]].game; return dlSel;
}
static int dlTopo(const int* ord, int k) {
    int y = 0, g = -1;
    for (int i = 0; i <= k; i++) { int q = dlGrupo(queue[ord[i]].state); if (q != g) { y += DL_TIT + (g >= 0 ? 8 : 0); g = q; } if (i < k) y += DL_H + DL_G; }
    return y;
}
// Ação do botão X na linha. Na fila e instalando não há uma ação segura para um toque só: X abre as opções.
static const char* dlCurto(int a) {
    switch (a) { case LUME_ACT_PAUSE: return "Pausar"; case LUME_ACT_RESUME: return "Continuar"; case LUME_ACT_RETRY: return "Tentar de novo"; case LUME_ACT_INSTALL: return "Instalar"; case LUME_ACT_PLAY: return "Jogar"; case LUME_ACT_LAUNCH: return "Abrir"; default: return 0; }
}
static void tempoTxt(SB& t, int s) { if (s >= 3600) t.s("faltam ").i(s / 3600).s(" h ").i(s % 3600 / 60).s(" min"); else if (s >= 90) t.s("faltam ").i((s + 30) / 60).s(" min"); else t.s("falta cerca de 1 min"); }
static void desenhaBaixa(int qi, int x, int y, int w, bool foco) {
    const QItem& q = queue[qi]; const Game& g = games[q.game]; int s = q.state, tx = x + 114, dir = x + w - 28; bool anda = s == LUME_DL_DOWNLOADING || s == LUME_DL_INSTALLING || s == LUME_DL_PAUSED;
    fillRound(x, y, w, DL_H, 20, foco ? T->chapa2 : T->chapa); if (T->claro) strokeRound(x, y, w, DL_H, 20, 1, T->linha); marcaLinha(x, y, w, DL_H, g.title);
    desenhaCapa(q.game, x + 18, y + 18, 72, 96, 10, 255, 0, true, 72);
    if (foco) {
        const char* a1 = dlCurto(primaryAction(q.game)); if (primaryAction(q.game) == LUME_ACT_RETRY && soDescompactar(qi)) a1 = "Descompactar"; int w2 = botaoW("Opções", LF_M24, 20, B_TRI); dir -= w2; botao(dir, y + 38, 56, "Opções", BT_CHAPA, false, w2, B_TRI, -1, 20);
        if (a1) { int w1 = botaoW(a1, LF_M24, 20, B_X); dir -= w1 + 12; botao(dir, y + 38, 56, a1, BT_PRINCIPAL, false, w1, B_X, -1, 20); }
        dir -= 28;
    }
    int bdir = dir; if (anda) { SB p; p.clear(); p.i((int)(q.prog * 100)).s("%"); drawTextR(LF_M28, dir, y + 18, p.b, T->texto); dir -= 92; }
    const char* nota = anda ? 0 : q.note[0] ? q.note : s == LUME_DL_FAILED ? "Confira a internet e tente de novo." : 0; if (!anda && !nota) y += 14;     // duas linhas só: no meio da altura
    drawTextFit(LF_M28, tx, y + 18, g.title, T->texto, dir - tx);
    SB t; t.clear(); t.s(dlLabelFor(q.game, s)); bool vel = s == LUME_DL_DOWNLOADING && q.speed > 0;
    if (vel) { int v = (int)(q.speed * 10 + .5f); t.s("  •  ").i(v / 10).s(",").i(v % 10).s(" MB/s"); if (q.eta > 0) { t.s("  •  "); tempoTxt(t, q.eta); } }
    t.s("  •  ").s(PL_NAME[g.plat]); if (g.sizeMB > 0 || g.sizeKB > 0) { t.s("  •  "); fmtGameSize(t, g); } if (g.comp) t.s("  •  Compactado");
    Col c = s == LUME_DL_FAILED ? T->erro : s == LUME_DL_DONE || s == LUME_DL_INSTALLED ? T->ok : T->apoio;
    if (anda) { drawTextFit(LF_R24, tx, y + 58, q.note[0] && !vel ? q.note : t.b, T->apoio, bdir - tx); barra(tx, y + 102, bdir - tx, 8, q.prog, T->brasa); return; }
    drawTextFit(LF_R24, tx, y + 56, t.b, c, dir - tx);
    if (nota) drawTextFit(LF_R24, tx, y + 88, nota, s == LUME_DL_FAILED ? T->texto : T->apoio, dir - tx);
}
static void desenhaDownloads() {
    int x = drawText(LF_L64, MX(), textYCenter(LF_L64, 120, 56), "Downloads", T->texto) + 28, a = queueActive(); SB t; t.clear(); if (a) t.i(a).s(" em andamento"); else if (nQueue) t.s("Nada em andamento");
    if (syncMode == 2 && syncTotal > 0) { if (t.n) t.s("  •  "); t.s("Capas ").i(syncDone).s(" de ").i(syncTotal); }
    if (t.n) drawTextFit(LF_R24, x, textYCenter(LF_R24, 120, 56), t.b, T->apoio, SW - MX() - x);
    if (!nQueue) { telaVazia(380, IC_BAIXAR, "Nenhum download", "Escolha um jogo na Loja e aperte Triângulo para baixar.", "Ir para a Loja"); return; }
    static const char* const N[3] = {"Em andamento", "Baixados", "Histórico"}; int ord[256], n = dlOrder(ord), s = dlAcha(ord, n), g = -1, y = DL_Y0 - fround(rolaDl.p);
    Corte o = clipSet(0, DL_Y0, SW, 1012 - DL_Y0);
    for (int k = 0; k < n; k++) {
        int q = dlGrupo(queue[ord[k]].state); if (q != g) { if (g >= 0) y += 8; if (y > DL_Y0 - DL_TIT && y < 1012) drawText(LF_M24, MX() + 4, y + 10, N[q], T->apoio); y += DL_TIT; g = q; }
        if (y + DL_H + 8 > DL_Y0 && y < 1012) desenhaBaixa(ord[k], MX(), y, LARG(), k == s); y += DL_H + DL_G;
    }
    clipVolta(o); int tot = dlTopo(ord, n - 1) + DL_H; rolagem(SW - MX() + (estreita() ? 24 : 34), DL_Y0 + 8, CORPO_FIM - DL_Y0 - 8, rolaDl.p, CORPO_FIM - DL_Y0, tot);
}

// ---------------------------------------------------------------- Comunidade: salas, conversa e, em 16:9, sobre a sala
static void painel(int x, int y, int w, int h) { fillRound(x, y, w, h, 22, T->chapa); if (T->claro) strokeRound(x, y, w, h, 22, 1, T->linha); }
static void desenhaComunidade() {
    int tx = drawText(LF_L64, MX(), textYCenter(LF_L64, 120, 56), "Comunidade", T->texto) + 28; const int y0 = 208, y1 = 1000; const char* av = commAviso[0] ? commAviso : 0;
    if (commEst == 0) { telaVazia(340, IC_GENTE, "Entre na sua Conta Lume", "É a mesma conta do computador. Você entra com um código na tela, sem digitar senha.", "Entrar na Conta Lume"); return; }
    if (commEst == 1) { telaVazia(380, av ? IC_ALERTA : IC_GENTE, av ? "A Comunidade não abriu" : "Abrindo a Comunidade…", av); return; }
    if (commEst == 4) { telaVazia(380, IC_ALERTA, "Comunidade indisponível", av); return; }
    if (commEst == 3) {
        painel(MX(), y0, LARG(), y1 - y0); int x = MX() + 48, w = LARG() - 96, y = y0 + 36, bw = botaoW("Aceito as regras", LF_M24, 30, B_X); drawText(LF_L40, x, y, "Regras da Comunidade", T->texto); y += 70;
        for (int i = 0; i < nCommRegras && y < y1 - 160; i++) { fillRound(x + 4, y + 13, 8, 8, 4, T->luz); y += wrapText(LF_R24, x + 30, y, commRegras[i], T->texto, w - 30, 32, 2, true) * 32 + 6; }
        botao(x, y1 - 84, 60, "Aceito as regras", BT_PRINCIPAL, false, bw, B_X, -1, 30); if (av) drawTextFit(LF_R24, x + bw + 28, textYCenter(LF_R24, y1 - 84, 60), av, T->apoio, w - bw - 28); return;
    }
    if (av) drawTextFit(LF_R24, tx, textYCenter(LF_R24, 120, 56), av, T->apoio, SW - MX() - tx);
    const int lh = 84; int lw = estreita() ? 340 : 400, x = MX(), cabe = (y1 - y0 - 24) / lh; painel(x, y0, lw, y1 - y0);
    if (commSel >= nCommSalas) commSel = nCommSalas ? nCommSalas - 1 : 0; int ini = commSel >= cabe ? commSel - cabe + 1 : 0;
    if (!nCommSalas) wrapText(LF_R24, x + 28, y0 + 28, "Nenhuma sala ainda.", T->apoio, lw - 56, 34, 3, true);
    for (int i = ini; i < nCommSalas && i < ini + cabe; i++) {
        int ry = y0 + 14 + (i - ini) * lh; bool foco = commAberta < 0 && i == commSel; if (foco || i == commAberta) fillRound(x + 12, ry, lw - 24, lh - 8, 18, T->claro ? T->dica : T->chapa2);
        SB t, q; t.clear(); t.s("#").s(commSalas[i].nome); q.clear(); if (commSalas[i].aqui) q.i(commSalas[i].aqui).s(" aqui"); int qw = q.n ? textW(LF_R24, q.b) + 16 : 0;
        drawTextFit(LF_M28, x + 30, textYCenter(LF_M28, ry, lh - 8), t.b, T->texto, lw - 60 - qw); if (qw) drawTextR(LF_R24, x + lw - 30, textYCenter(LF_R24, ry, lh - 8), q.b, T->luz);
        marcaLinha(x + 12, ry, lw - 24, lh - 8, t.b); if (foco) strokeRound(x + 8, ry - 4, lw - 16, lh, 22, 4, T->luz);
    }
    int mx = x + lw + 20, rw = estreita() ? 0 : 320, mw = SW - MX() - mx - (rw ? rw + 20 : 0); bool ab = commAberta >= 0 && commAberta < nCommSalas; painel(mx, y0, mw, y1 - y0);
    if (rw) {
        const CommSala* s = ab ? &commSalas[commAberta] : nCommSalas ? &commSalas[commSel] : 0; int rx = mx + mw + 20, ry = y0 + 28; painel(rx, y0, rw, y1 - y0);
        if (s) {
            SB t; t.clear(); t.s("#").s(s->nome); drawTextFit(LF_M28, rx + 28, ry, t.b, T->texto, rw - 56); ry += 48;
            ry += wrapText(LF_R24, rx + 28, ry, s->tema[0] ? s->tema : "Sala do Lume", T->apoio, rw - 56, 32, 8, true) * 32 + 24;
            t.clear(); t.i(s->aqui).s(s->aqui == 1 ? " pessoa aqui agora" : " pessoas aqui agora"); wrapText(LF_R24, rx + 28, ry, t.b, s->aqui ? T->luz : T->apoio, rw - 56, 32, 2, true);
        }
    }
    if (!ab) { wrapText(LF_R28, mx + 40, y0 + 36, "Abra uma sala para ver a conversa e escrever.", T->apoio, mw - 80, 40, 3, true); return; }
    int base = y1 - 100, y = base - 8; campo(mx + 20, y1 - 84, mw - 40, 64, commTexto, "Escrever uma mensagem", false); Corte o = clipSet(mx, y0 + 12, mw, base - y0 - 12);
    if (!nCommMsgs) wrapText(LF_R24, mx + 32, y0 + 32, "Nenhuma mensagem ainda. Diga oi!", T->apoio, mw - 64, 34, 2, true);
    if (commRolagem > nCommMsgs - 1) commRolagem = nCommMsgs ? nCommMsgs - 1 : 0;
    for (int i = nCommMsgs - 1 - commRolagem; i >= 0 && y > y0; i--) {     // as mais novas embaixo
        const CommMsg& m = commMsgs[i]; int l = imax(1, wrapText(LF_R24, 0, 0, m.texto, T->texto, mw - 64, 32, 6, false)); y -= 36 + l * 32 + 18;
        int nx = drawTextFit(LF_M24, mx + 32, y, m.nick[0] ? m.nick : "Jogador Lume", m.minha ? T->texto : T->luz, mw - 80 - textW(LF_R24, m.quando)); drawText(LF_R24, nx + 16, y, m.quando, T->apoio);
        wrapText(LF_R24, mx + 32, y + 36, m.texto, T->texto, mw - 64, 32, 6, true);
    }
    clipVolta(o);
}

// ---------------------------------------------------------------- Ajustes: uma lista só, que rola
enum { AJ_TITULO, AJ_OPCAO, AJ_PERFIL, AJ_NUVEM, AJ_CTL, AJ_WIFI, AJ_ENERGIA, AJ_INFO };
struct Ajuste { int tipo, i; const char* t; const char* v; };
static Ajuste ajs[64]; static int nAj = 0, ajSel = 1;
static const char* ajSobre() { static SB t; t.clear(); t.s("Lume ").s(LUME_LINUX_OU(bartopVer, LUME_VERSION_STR)).s(LUME_LINUX_OU(" no Bartop", " no PS4")); return t.b; }
static void ajMonta() {
    nAj = 0; auto p = [](int tp, int i, const char* t = 0, const char* v = 0) { if (nAj < 64) ajs[nAj++] = Ajuste{tp, i, t, v}; };
    auto op = [&](const char* k) { int i = setIdx(k); if (i >= 0) p(AJ_OPCAO, i); };
    p(AJ_TITULO, 0, "Conta e nuvem"); p(AJ_PERFIL, 0); for (int i = 0; i < NCLOUD - 1; i++) p(AJ_NUVEM, i);
    p(AJ_TITULO, 0, "Aparência"); op("tema"); op("vista"); op("grid"); op("fundo"); op("emu_empty");
    p(AJ_TITULO, 0, "Som do Lume"); op("som_menu"); op("mudo");
    p(AJ_TITULO, 0, "Durante o jogo"); op("scale"); op("smooth"); op("scanlines"); op("hud");
    p(AJ_TITULO, 0, "Downloads"); op("zip_rom");
#ifdef LUME_LINUX
    p(AJ_TITULO, 0, "Modo TV"); op("spotify"); p(AJ_INFO, 0, "Netflix, YouTube e espelhar o celular", "Na aba TV. Só rodam enquanto estão abertos.");
    p(AJ_TITULO, 0, "Bartop"); p(AJ_CTL, 0); p(AJ_WIFI, 0); op("som"); op("tela_res"); op("tela_formato"); op("remoto"); p(AJ_NUVEM, NCLOUD - 1); p(AJ_ENERGIA, 0); op("tempos");
    p(AJ_TITULO, 0, "Pastas e ajuda"); p(AJ_INFO, 0, "Seus jogos", "/data/lume/roms/<console>"); p(AJ_INFO, 0, "BIOS", "/data/lume/bios"); p(AJ_INFO, 0, "Saves e estados", "/data/lume/saves e /data/lume/states");
#else
    p(AJ_TITULO, 0, "Lume"); p(AJ_NUVEM, NCLOUD - 1); op("tempos");
    p(AJ_TITULO, 0, "Pastas e ajuda"); p(AJ_INFO, 0, "Seus jogos", "/data/lume/roms/<console> (nomes do Batocera e do RetroBat) ou lume/roms no pendrive"); p(AJ_INFO, 0, "Jogos na rede", "/data/lume-retro/rede.txt (servidor: endereço local, externo e senha)");
    p(AJ_INFO, 0, "BIOS", "/data/lume/bios"); p(AJ_INFO, 0, "Saves e estados", "/data/lume/saves e /data/lume/states"); p(AJ_INFO, 0, "Arquivos das listas", "/data/lume-retro/listas-roms.txt (links) ou /data/lume-retro/listas/*.json"); p(AJ_INFO, 0, "Pasta dos PKG", "/user/data/pkg (Package Installer do GoldHEN)");
#endif
    p(AJ_INFO, 0, "Menu durante o jogo", "L3 e R3 juntos, ou segure o touchpad"); p(AJ_INFO, 0, "Start e Select", "Options é Start e o touchpad é Select"); p(AJ_INFO, 0, "Sobre", ajSobre());
    if (ajSel >= nAj) ajSel = nAj - 1; if (ajs[ajSel].tipo == AJ_TITULO) ajSel++;
}
static const int AJ_H = 76, AJ_G = 10, AJ_TIT = 60, AJ_Y0 = 196, AJ_Y1 = 904;
static int ajTopo(int k) { int y = 0; for (int i = 0; i < k; i++) y += ajs[i].tipo == AJ_TITULO ? AJ_TIT : AJ_H + AJ_G; return y; }
static const char* ajAjuda(const Ajuste& a) {
    switch (a.tipo) {
        case AJ_OPCAO: return SETTINGS[a.i].help; case AJ_PERFIL: return PROFILE_HELP; case AJ_NUVEM: return a.i == 0 && contaAjuda[0] ? contaAjuda : CLOUD_HELP[a.i]; case AJ_WIFI: return "Mostra as redes por perto e conecta o Bartop.";
        case AJ_CTL: return "Conecta um controle de PS4, PS5 ou outro Bluetooth. Depois, basta apertar PS."; case AJ_ENERGIA: return "Pergunta se é para reiniciar, desligar ou cancelar."; case AJ_INFO: return a.v; default: return "";
    }
}
static void desenhaAjustes() {
    ajMonta(); drawText(LF_L64, MX(), textYCenter(LF_L64, 120, 56), "Ajustes", T->texto); int y = AJ_Y0 - fround(rolaAj.p), x = MX(), w = LARG(); const Col nada = {0, 0, 0, 0};
    Corte o = clipSet(0, AJ_Y0, SW, AJ_Y1 - AJ_Y0);
    for (int k = 0; k < nAj; k++) {
        const Ajuste& a = ajs[k]; int h = a.tipo == AJ_TITULO ? AJ_TIT : AJ_H; bool foco = k == ajSel;
        if (y + h + 6 > AJ_Y0 && y < AJ_Y1) switch (a.tipo) {
            case AJ_TITULO: drawText(LF_M24, x + 4, y + 18, a.t, T->apoio); break;
            case AJ_OPCAO: linhaLista(x, y, w, h, SETTINGS[a.i].label, SETTINGS[a.i].ch[SETTINGS[a.i].value], foco, 0, nada, foco); break;
            case AJ_PERFIL: linhaLista(x, y, w, h, "Seu perfil", !profLinked ? "Entre na conta" : profNick[0] ? profNick : "Sem apelido", foco, 62); desenhaAvatar(x + 24, y + h / 2); break;
            case AJ_NUVEM: linhaLista(x, y, w, h, CLOUD_LABEL[a.i], cloudVal[a.i], foco); break;
#ifdef LUME_LINUX
            case AJ_CTL: linhaLista(x, y, w, h, "Controles sem fio", ctlLinha, foco); break;
            case AJ_WIFI: linhaLista(x, y, w, h, "Wi-Fi", wifiLinha, foco); break;
            case AJ_ENERGIA: linhaLista(x, y, w, h, "Reiniciar ou desligar", "Escolher", foco); break;
#endif
            default: linhaLista(x, y, w, h, a.t, a.v, foco); break;
        }
        y += a.tipo == AJ_TITULO ? AJ_TIT : AJ_H + AJ_G;
    }
    clipVolta(o); rolagem(SW - MX() + (estreita() ? 24 : 34), AJ_Y0, AJ_Y1 - AJ_Y0, rolaAj.p, AJ_Y1 - AJ_Y0, ajTopo(nAj));
    wrapText(LF_R24, x + 4, 898, ajAjuda(ajs[ajSel]), T->apoio, w - 8, 34, 2, true);
}
