// Janelas do Lume (detalhes, opções, teclado, conta, atualização, Wi-Fi...), o painel Filtros, as dicas, os avisos e o quadro inteiro.
// Todas usam a mesma peça janela() de lume_pecas.h. Incluído por lume_core.cpp depois de lume_telas.h.
#pragma once

static float jv() { return janA.v; }
static Col itemJanela() { return T->claro ? T->dica : T->chapa2; }
static void doisBotoes(const Jan& j, int y, const char* a, const char* b, int foco) { int w = (j.cw - 20) / 2; acaoJanela(j.cx, y, w, 68, a, foco == 0); acaoJanela(j.cx + w + 20, y, w, 68, b, foco == 1); }

static void opcaoTexto(SB& r, int o) {     // "Jogo base  •  Archive  •  12,3 GB  •  Europa"
    const Game& O = games[o]; const char* tipo = O.genre && *O.genre && !streq(O.genre, "Jogo") ? O.genre : "Jogo base"; char rot[90]; if (O.romDl) { romOptionLabel(O, rot, sizeof rot); tipo = rot; }
    r.clear(); r.s(tipo).s("  •  ").s(sourceLabel(o)); SB z; z.clear(); fmtGameSize(z, O); if (z.n) r.s("  •  ").s(z.b);
    const char* rg = fastRegionLabel(O); if (!O.romDl && !streq(rg, "Região")) r.s("  •  ").s(rg); if (O.players && *O.players) r.s("  •  ").s(O.players);
    int q = queueFind(o); if (q >= 0) r.s("  •  ").s(dlLabelFor(o, queue[q].state));
}
static void janelaDetalhes() {
    int g = modalGameIndex(); if (g < 0 || g >= nGames) return; const Game& G = games[g]; int var = groupSize(g), pa = primaryAction(g); Jan j = janela(estreita() ? 1296 : 1360, var > 1 ? 800 : 640, 0, 0, jv());
    int cg = g; if (!G.capaGer && var > 1) for (int o = groupRep[g]; o >= 0; o = groupNext[o]) if (games[o].capaGer) { cg = o; break; }     // opção sem capa usa a de outra do mesmo jogo
    desenhaCapa(cg, j.cx, j.cy, 315, 420, 16, 255, 0, true, 315);
    int x = j.cx + 315 + 44, w = j.x + j.w - 56 - x, y = j.cy - 8, by = j.y + j.h - 160; y += wrapText(LF_L40, x, y, G.title, T->texto, w, 48, 2, true) * 48 + 10;
    SB t; t.clear(); t.s(PL_NAME[G.plat]); if (G.genre && *G.genre && !streq(G.genre, PL_NAME[G.plat])) t.s("  •  ").s(G.genre); if (G.year > 0) t.s("  •  ").i(G.year); drawTextFit(LF_R24, x, y, t.b, T->apoio, w); y += 36;
    t.clear(); fmtGameSize(t, G); if (G.players && *G.players) t.s("  •  ").s(G.players);
    t.s("  •  ").s(G.rom ? (isNetGame(G) ? "Na rede" : "Já está aqui") : G.romDl ? "ROM" : G.comp ? "Compactado" : G.plat == PL_HB ? "Homebrew" : G.plat == PL_EMU ? "Emulador" : "PKG"); if (G.titleId && *G.titleId) t.s("  •  ").s(G.titleId);
    drawTextFit(LF_R24, x, y, t.b, T->apoio, w); y += 52;
    if (var > 1) {       // todas as opções deste jogo (fontes, patch, DLC); cima e baixo escolhem, o botão vale só para a marcada
        const int LH = 52; int cabe = imax(1, imin(6, (by - 56 - y - 42) / LH)), pri = iclamp(modalOpt - cabe / 2, 0, imax(0, var - cabe)), k = 0; t.clear(); t.s("Opções para baixar  •  ").i(modalOpt + 1).s(" de ").i(var); drawText(LF_M24, x, y, t.b, T->texto); y += 42;
        for (int o = groupRep[g]; o >= 0 && k < pri + cabe; o = groupNext[o], k++) {
            if (k < pri) continue; bool on = k == modalOpt; SB r; opcaoTexto(r, o);
            if (on) { fillRound(x - 16, y, w + 16, LH - 4, 16, itemJanela()); strokeRound(x - 16, y, w + 16, LH - 4, 16, 3, T->luz); }
            drawTextFit(LF_R24, x, textYCenter(LF_R24, y, LH - 4), r.b, on ? T->texto : T->apoio, w - 16); y += LH;
        }
        if (var > cabe) rolagem(x + w + 14, y - cabe * LH, cabe * LH - 4, (float)pri, cabe, var);
    } else wrapText(LF_R24, x, y, G.desc, T->texto, w, 34, imax(1, (by - 50 - y) / 34), true);
    int q = queueFind(g);
    if (q >= 0 && (queue[q].state == LUME_DL_DOWNLOADING || queue[q].state == LUME_DL_INSTALLING)) { t.clear(); t.s(dlLabel(queue[q].state)).s("  ").i((int)(queue[q].prog * 100)).s("%"); int e = drawText(LF_R24, x, by - 44, t.b, T->texto); barra(e + 20, by - 30, 300, 8, queue[q].prog, T->brasa); }
    int bx = x; const char* r[3] = {actionLabel(pa, g), ehFavorito(g) ? "Desfavoritar" : "Favoritar", "Voltar"};
    for (int i = pa == LUME_ACT_NONE ? 1 : 0; i < 3; i++) { int bw = textW(LF_M28, r[i]) + 64; acaoJanela(bx, by, bw, 64, r[i], modalBtn == i); bx += bw + 16; }
    dicasLimpa(); dica(B_X, "Confirmar"); if (pa != LUME_ACT_NONE) dica(B_TRI, r[0]); if (var > 1) dica(B_DIR, "Opções"); dica(B_BOLA, "Fechar"); janelaDicas(j); janelaFim();
}
static void janelaMenu() {    // opções de um jogo, de um console ou de um download
    SB t; t.clear(); int q = actGame >= 0 ? queueFind(actGame) : -1; const char* tit = actGame >= 0 ? games[actGame].title : actSys >= 0 ? PL_NAME[SYS_PL[actSys]] : "";
    if (actSys >= 0) { conEstado(t, actSys); if (SYS_SUB[actSys]) t.s("  •  ").s(SYS_SUB[actSys]); if (SYS_CORE[actSys]) t.s("\nEmulador: ").s(SYS_CORE[actSys]); t.s("\nPasta: /data/lume/roms/").s(SYS_FOLDER[actSys]); }
    else if (q >= 0) { t.s(dlLabelFor(actGame, queue[q].state)); if (queue[q].note[0]) t.s("  •  ").s(queue[q].note); } else if (actGame >= 0) infoJogo(t, actGame);
    const int W = 820; int ln = t.n ? wrapText(LF_R24, 0, 0, t.b, T->apoio, W - 112, 34, 4, false) : 0, ph = nActOpts > 8 ? 66 : 74;
    Jan j = janela(W, 44 + 62 + ln * 34 + 14 + nActOpts * ph + 92, tit, 0, jv()); if (ln) wrapText(LF_R24, j.cx, j.cy, t.b, q >= 0 && queue[q].state == LUME_DL_FAILED ? T->erro : T->apoio, j.cw, 34, 4, true); j.cy += ln * 34 + 14;
    for (int i = 0; i < nActOpts; i++) acaoJanela(j.cx, j.cy + i * ph, j.cw, ph - 10, opcaoNome(actOpts[i]), i == actSel, actOpts[i] == LUME_ACT_DELETE_PKG || actOpts[i] == LUME_ACT_CANCEL || actOpts[i] == OP_APAGAR);
    dicasLimpa(); dica(B_X, "Confirmar"); dica(B_BOLA, "Fechar"); janelaDicas(j); janelaFim();
}
static void janelaAvatar() {
    const int cel = estreita() ? 112 : 128, g = 26, ph = cel + 64; Jan j = janela(8 * cel + 7 * g + 112, 106 + 12 + 2 * ph + 84, "Escolha o seu avatar", 0, jv()); j.cy += 12;
    for (int i = 0; i < LUME_AVATAR_MAX; i++) {
        int x = j.cx + i % 8 * (cel + g), y = j.cy + i / 8 * ph; if (avArt[i].px) drawImgEsc(avArt[i], x, y, cel, cel, cel / 2); else fillRound(x, y, cel, cel, cel / 2, itemJanela());
        if (i == avSel) contorno(x, y, cel, cel, cel / 2); else if (i == profAvatar) strokeRound(x - 4, y - 4, cel + 8, cel + 8, cel / 2 + 4, 2, T->apoio);
        drawTextFitC(LF_R24, x + cel / 2, y + cel + 12, AV_NAME[i], i == avSel ? T->texto : T->apoio, cel + g - 6);
    }
    dicasLimpa(); dica(B_X, "Salvar na conta"); dica(B_BOLA, "Voltar"); janelaDicas(j); janelaFim();
}
static void janelaTeclado() {     // busca e mensagem da Comunidade
    const Tecla5 U[4] = {{"Espaço", 0, 4, B_TRI, false}, {"Apagar", 4, 6, B_QUAD, false}, {"Limpar", 6, 8, -1, false}, {kbChat ? "Enviar" : "Pronto", 8, 10, -1, true}};
    Jan j = janela(tecladoLarg() + 112, 44 + 62 + 128 + 5 * 68 + 76, kbChat ? "Escrever mensagem" : "Buscar", 0, jv()); campo(j.cx, j.cy, j.cw, 72, kbChat ? commTexto : searchQ, kbChat ? "Diga algo para a sala" : "Nome do jogo", true);
    SB t; t.clear(); if (kbChat) { if (commAberta >= 0) t.s("Sala #").s(commSalas[commAberta].nome); } else if (!searchQ[0]) t.s("A lista muda enquanto você escreve."); else { contaJogos(t, nVis); if (nVis) t.s("  •  ").s(games[vis[0]].title); }
    drawTextFit(LF_R24, j.cx + 8, j.cy + 84, t.b, T->apoio, j.cw - 16); tecladoDesenha(j.cx, j.cy + 128, kbRows(), U, 4, kbRow, kbCol);
    dicasLimpa(); dica(B_X, "Digitar"); dica(B_QUAD, "Apagar"); dica(B_OPT, kbChat ? "Enviar" : "Pronto"); dica(B_BOLA, "Fechar"); janelaDicas(j); janelaFim();
}
static void janelaQr() {          // entrar na conta pelo celular: nenhuma senha é digitada aqui
    Jan j = janela(1296, 700, "Entre na Conta Lume pelo celular", 0, jv()); const int q = 440; int y = j.cy + 12, x = j.cx + q + 52, w = j.x + j.w - 56 - x; fillRound(j.cx, y, q, q, 18, C_BRANCO);
    if (qrM.m && pairQrN) drawMasc(qrM, j.cx + (q - qrM.w) / 2, y + (q - qrM.h) / 2, C_PRETO); else drawTextC(LF_R24, j.cx + q / 2, textYCenter(LF_R24, y, q), "Gerando o código…", C_PRETO);
    auto passo = [&](const char* n, const char* a, const char* b) { drawText(LF_M28, x, y, n, T->luz); y += wrapText(LF_M28, x + 40, y, a, T->texto, w - 40, 38, 2, true) * 38; if (b) y += wrapText(LF_R24, x + 40, y + 2, b, T->apoio, w - 40, 32, 2, true) * 32; y += 16; };
    passo("1", "Aponte a câmera para o código", pairUrl[0] ? pairUrl : 0); passo("2", "Entre ou crie a conta, é grátis", 0); passo("3", "Confirme este código:", 0);
    char c[24]; int k = 0; for (int i = 0; pairCode[i] && k < 20; i++) { if (i == 3) c[k++] = ' '; c[k++] = pairCode[i]; } c[k] = 0; const char* m = k ? c : "…";
    int bw = imin(w - 40, textW(LF_L64, m) + 72); fillRound(x + 40, y, bw, 92, 24, itemJanela()); drawTextC(LF_L64, x + 40 + bw / 2, textYCenter(LF_L64, y, 92), m, T->texto); marcaControle(x + 40, y, bw, 92, m);
    wrapText(LF_R24, x, y + 112, pairStatus, T->apoio, w, 32, 2, true); dicasLimpa(); dica(B_BOLA, "Cancelar"); janelaDicas(j); janelaFim();
}
static void janelaConta() {       // conta obrigatória para baixar
    Jan j = janela(1120, 590, "Conecte a sua Conta Lume", "Com ela você baixa jogos e guarda os saves na nuvem. É grátis, e você entra pelo celular, sem digitar senha aqui.", jv());
    static const char* const P[3] = {"Baixar os jogos da Loja", "Saves e estados guardados na nuvem", LUME_LINUX_OU("Trocou de aparelho? Nada se perde", "Trocou de PS4 ou formatou? Nada se perde")};
    for (int i = 0; i < 3; i++, j.cy += 54) { fillRound(j.cx, j.cy + 4, 40, 40, 20, itemJanela()); drawIcone(IC_CERTO, j.cx + 20, j.cy + 24, 24, T->ok, 28); drawText(LF_R28, j.cx + 58, textYCenter(LF_R28, j.cy + 4, 40), P[i], T->texto); }
    acaoJanela(j.cx, j.cy + 20, textW(LF_M28, "Entrar ou criar conta") + 72, 68, "Entrar ou criar conta", true);
    dicasLimpa(); dica(B_X, "Entrar ou criar conta"); if (LUME_LINUX_OU(true, false)) dica(B_TRI, "Sem internet? Abrir o Wi-Fi"); janelaDicas(j); janelaFim();
}
static void janelaApagar() {
    SB s; s.clear(); s.s(apgGame >= 0 && apgGame < nGames ? games[apgGame].title : "").s(" sai deste aparelho. Os saves ficam. Não dá para desfazer.");
    Jan j = janela(1000, 44 + 62 + 3 * 34 + 14 + 68 + 96, "Apagar do disco?", s.b, jv());
    doisBotoes(j, j.cy + 8, "Apagar", "Cancelar", apgBtn); dicasLimpa(); dica(B_X, "Confirmar"); dica(B_BOLA, "Cancelar"); janelaDicas(j); janelaFim();
}
static void janelaEmu() {
    const char* t = emuSaindo ? "Sair do modo emulador?" : "Entrar no modo emulador?";
    const char* s = emuSaindo ? "A Loja e o resto do Lume voltam a carregar. Leva alguns segundos." : "O Lume tira a Loja da memória e fica só com os emuladores e as ROMs. Os jogos rodam mais leves. Os downloads continuam.";
    Jan j = janela(1000, 44 + 62 + 3 * 34 + 14 + 68 + 96, t, s, jv());
    doisBotoes(j, j.cy + 8, emuSaindo ? "Sair" : "Entrar", emuSaindo ? "Ficar" : "Pular", emuBtn); dicasLimpa(); dica(B_X, "Confirmar"); dica(B_BOLA, emuSaindo ? "Ficar" : "Pular"); janelaDicas(j); janelaFim();
}
static void janelaAtualiza() {
    const char *a = "Instalar agora", *pe = LUME_LINUX_OU("Seus jogos, saves e ajustes ficam. No fim, o Lume pede para reiniciar.", "Feche o Lume, exclua a instalação atual e instale o arquivo de /user/data/pkg pelo Package Installer do GoldHEN.");
    SB t, s; t.clear(); t.s("Versão ").s(updVer).s(" pronta"); s.clear(); s.s("Você está na ").s(LUME_LINUX_OU(bartopVer, LUME_VERSION_STR)).s(". A nova já foi baixada e conferida.");
#ifdef LUME_LINUX
    if (updReinicia) { a = "Reiniciar agora"; t.clear(); t.s("Versão ").s(updVer).s(" instalada"); s.clear(); s.s("O Bartop liga duas vezes seguidas e abre o Lume sozinho."); pe = "Se escolher Depois, ela entra na próxima vez que o Bartop ligar."; }
#endif
    int nl = updNotes[0] ? wrapText(LF_R24, 0, 0, updNotes, T->texto, 1008, 34, 6, false) : 0, pl = wrapText(LF_R24, 0, 0, pe, T->apoio, 1008, 34, 3, false);
    Jan j = janela(1120, 44 + 62 + 48 + (nl ? nl * 34 + 62 : 0) + pl * 34 + 22 + 68 + 96, t.b, s.b, jv());
    if (nl) { drawText(LF_M24, j.cx, j.cy + 2, "O que mudou", T->apoio); wrapText(LF_R24, j.cx, j.cy + 42, updNotes, T->texto, j.cw, 34, 6, true); j.cy += nl * 34 + 62; }
    wrapText(LF_R24, j.cx, j.cy, pe, T->apoio, j.cw, 34, 3, true); doisBotoes(j, j.cy + pl * 34 + 22, a, "Depois", updBtn); dicasLimpa(); dica(B_X, "Confirmar"); dica(B_BOLA, "Depois"); janelaDicas(j); janelaFim();
}
#ifdef LUME_LINUX
static void janelaRemoto() {
    SB s; s.clear(); s.s(remNome).s(" quer ver e controlar este Bartop. Só autorize se for você e se o código for igual ao do computador:"); Jan j = janela(1120, 540, "Autorizar este computador?", s.b, jv());
    char c[12]; int k = 0; for (int i = 0; remCod[i] && k < 10; i++) { if (i == 3) c[k++] = ' '; c[k++] = remCod[i]; } c[k] = 0; drawText(LF_L64, j.cx, j.cy, c, T->luz); j.cy += 92;
    drawTextFit(LF_R24, j.cx, j.cy, "Depois ele conecta sozinho. Para esquecer: Ajustes, Acesso remoto.", T->apoio, j.cw); doisBotoes(j, j.cy + 54, "Autorizar", "Recusar", remBtn); dicasLimpa(); dica(B_X, "Confirmar"); dica(B_BOLA, "Recusar"); janelaDicas(j); janelaFim();
}
static void janelaWifi() {
    if (wifiTeclado) {
        Tecla5 U[5]; for (int k = 0; k < 5; k++) U[k] = Tecla5{wifiEspecial(k), k * 2, k * 2 + 2, -1, k == 4}; SB t; t.clear(); t.s("Senha de ").s(wifiNome); Jan j = janela(tecladoLarg() + 112, 44 + 62 + 100 + 5 * 68 + 76, t.b, 0, jv());
        campo(j.cx, j.cy, j.cw, 72, wifiSenha, "Maiúsculas e minúsculas fazem diferença", true); tecladoDesenha(j.cx, j.cy + 100, WIFI_TECLAS[wifiPag], U, 5, wifiRow, wifiRow == 4 ? wifiCol / 2 * 2 : wifiCol);
        dicasLimpa(); dica(B_X, "Digitar"); dica(B_QUAD, "Apagar"); dica(B_TRI, "Maiúsculas"); dica(B_OPT, "Conectar"); dica(B_BOLA, "Voltar"); janelaDicas(j); janelaFim(); return;
    }
    Jan j = janela(1120, 800, "Wi-Fi", 0, jv()); drawTextFit(LF_R24, j.cx, j.cy, wifiAviso, wifiOcupado ? T->luz : T->apoio, j.cw); j.cy += 50; if (wifiSel >= nWifi) wifiSel = nWifi ? nWifi - 1 : 0;
    const int lh = 72, cabe = 7; int ini = wifiSel >= cabe ? wifiSel - cabe + 1 : 0;
    for (int i = ini; i < nWifi && i < ini + cabe; i++) {
        const WifiRede& r = wifiRedes[i]; int y = j.cy + (i - ini) * (lh + 8); linhaLista(j.cx, y, j.cw, lh, r.nome, r.ligada ? "Conectado" : r.salva ? "Salva" : r.senha == 2 ? "Não compatível" : r.senha ? "Com senha" : "Aberta", i == wifiSel, 52, r.ligada ? T->ok : Col{0, 0, 0, 0}, false, T->carvao);
        for (int b = 0; b < 4; b++) { int h = 8 + b * 7; fillRound(j.cx + 28 + b * 10, y + lh / 2 + 15 - h, 7, h, 2, r.forca > b * 25 ? (r.ligada ? T->ok : T->texto) : T->linha); }     // força do sinal
    }
    rolagem(j.cx + j.cw + 18, j.cy, cabe * (lh + 8) - 8, (float)ini, cabe, nWifi);
    dicasLimpa(); if (nWifi) dica(B_X, "Conectar"); dica(B_QUAD, "Procurar de novo"); if (nWifi && wifiRedes[wifiSel].salva) dica(B_TRI, "Esquecer"); dica(B_BOLA, "Fechar"); janelaDicas(j); janelaFim();
}
static void janelaControles() {
    Jan j = janela(1120, 800, "Controles sem fio", 0, jv());
    static const char* const C[4][2] = {{"PS4", "Segure SHARE e PS até a luz piscar rápido."}, {"PS5", "Segure CREATE e PS até a luz piscar rápido."}, {"PS3", "Ligue pelo cabo USB uma vez e aperte PS."}, {"Outros", "Segure o botão de parear do controle."}};
    for (int i = 0; i < 4; i++, j.cy += 38) { drawText(LF_M24, j.cx, j.cy, C[i][0], T->texto); drawTextFit(LF_R24, j.cx + 110, j.cy, C[i][1], T->apoio, j.cw - 110); }
    drawTextFit(LF_M24, j.cx, j.cy + 16, ctlAviso, ctlOcupado ? T->luz : T->texto, j.cw); j.cy += 62; if (!nCtl) drawText(LF_R24, j.cx, j.cy + 8, "Nenhum controle pareado ainda.", T->apoio);
    if (ctlSel >= nCtl) ctlSel = nCtl ? nCtl - 1 : 0; const int lh = 68, cabe = 5; int ini = ctlSel >= cabe ? ctlSel - cabe + 1 : 0;
    for (int i = ini; i < nCtl && i < ini + cabe; i++) {
        const Controle& c = ctls[i]; SB e, n; e.clear(); if (!c.ligado) e.s("Aperte PS para conectar"); else { e.s("Conectado"); if (c.bateria >= 0) e.s("  •  bateria ").i(c.bateria).s("%"); }
        n.clear(); n.s(c.nome).s("  ").s(slen(c.id) == 17 ? c.id + 12 : "");      // o fim do endereço separa dois controles iguais
        linhaLista(j.cx, j.cy + (i - ini) * (lh + 8), j.cw, lh, n.b, e.b, i == ctlSel, 0, c.ligado ? T->ok : Col{0, 0, 0, 0}, false, T->carvao);
    }
    rolagem(j.cx + j.cw + 18, j.cy, cabe * (lh + 8) - 8, (float)ini, cabe, nCtl);
    dicasLimpa(); if (!ctlOcupado) dica(B_X, "Procurar de novo"); if (!ctlOcupado && ctlSel < nCtl && !ctls[ctlSel].ligado) dica(B_TRI, "Esquecer"); dica(B_BOLA, "Fechar"); janelaDicas(j); janelaFim();
}
static void janelaEnergia() {
    Jan j = janela(820, 44 + 62 + 48 + 3 * 78 + 84, "Reiniciar ou desligar?", "Os downloads param agora e continuam quando ele ligar.", jv()); static const char* const O[3] = {"Reiniciar", "Desligar", "Cancelar"};
    for (int i = 0; i < 3; i++) acaoJanela(j.cx, j.cy + i * 78, j.cw, 66, O[i], i == enSel); dicasLimpa(); dica(B_X, "Confirmar"); dica(B_BOLA, "Cancelar"); janelaDicas(j); janelaFim();
}
#endif

// ---------------------------------------------------------------- painel Filtros (entra pela direita)
enum { FL_ORDEM, FL_TIPO, FL_CONSOLE, FL_VISTA, FL_TAM, FL_LIMPA, FL_VER };
static int flOp[8], nFl = 0, flSel = 0; static bool flOn = false;
static void flMonta() {
    nFl = 0; flOp[nFl++] = FL_ORDEM; if (tipoN()) flOp[nFl++] = FL_TIPO; if (chipN() > 1) flOp[nFl++] = FL_CONSOLE; if (tab == TAB_JOGOS) flOp[nFl++] = FL_VISTA; if (!estanteOn()) flOp[nFl++] = FL_TAM;
    flOp[nFl++] = FL_LIMPA; flOp[nFl++] = FL_VER; if (flSel >= nFl) flSel = nFl - 1;
}
static void desenhaFiltros() {
    if (!flOn && gavetaA.v <= 0) return;
    flMonta(); const int w = 620, x = SW - w, cx = x + 48; int cw = SW - (estreita() ? 48 : 72) - cx, y = 64, g = gAlfa; CAMADA_NOVA();
    gAlfa = (int)(g * gavetaA.v); fillRect(0, 0, SW, SH, withA(T->claro ? T->texto : C_PRETO, 110)); gAlfa = g; CAMADA_NOVA(); gDx = fround((1 - gavetaA.v) * w); fillRect(x, 0, w, SH, T->chapa); drawText(LF_L40, cx, y, "Filtros", T->texto); y += 84;
    for (int i = 0; i < nFl; i++) {
        bool f = i == flSel; char nm[72]; const char *t = "", *v = "";
        switch (flOp[i]) {
            case FL_LIMPA: y += 14; acaoJanela(cx, y, cw, 64, "Limpar filtros", f); y += 80; continue;
            case FL_VER: { SB b; b.clear(); b.s("Ver "); contaJogos(b, nVis); acaoJanela(cx, y, cw, 64, b.b, f); continue; }
            case FL_ORDEM: t = "Ordem"; v = SORT_NAME[sortMode]; break; case FL_TIPO: t = "Tipo"; v = tipoNomes()[tipoSel < tipoN() ? tipoSel : 0]; break; case FL_CONSOLE: t = tab == TAB_JOGOS ? "Mostrar" : "Console"; chipNome(chipSel(), nm); v = nm; break;
            case FL_VISTA: t = "Ver como"; v = CH_VISTA[settingVal("vista")]; break; default: t = "Tamanho"; v = CH_GRID[settingVal("grid")]; break;
        }
        linhaLista(cx, y, cw, 76, t, v, f, 0, Col{0, 0, 0, 0}, f, T->carvao); y += 88;
    }
    dicasLimpa(); dica(B_X, flOp[flSel] >= FL_LIMPA ? "Confirmar" : "Mudar"); dica(B_BOLA, "Fechar"); dicasDesenha(cx, x + w - 24, DICA_CY, itemJanela()); gDx = 0;
}

// ---------------------------------------------------------------- dicas de baixo, avisos, primeira abertura e espera
static void desenhaDicas() {
    dicasLimpa(); bool grade = isGridTab(tab) && !(tab == TAB_LIB && !libLevel); int g = grade && nVis ? vis[imin(sel, nVis - 1)] : -1;
    if (tab == TAB_LIB && !libLevel && emuBanner && emuBannerVisivel()) { dica(B_X, "Entrar no modo emulador"); dica(B_BOLA, "Voltar"); }
    else if (tab == TAB_LIB && !libLevel) { if (zone == Z_SECTION) dica(B_X, "Procurar jogos"); else { if (nCon) { dica(B_X, "Abrir"); dica(B_TRI, "Opções"); } dica(B_QUAD, "Procurar jogos"); if (emuModo) dica(B_BOLA, "Sair do modo emulador"); } if (emuBannerVisivel()) dica(B_OPT, "Modo emulador"); }   // 2.6.9: OPTIONS entra; 2.6.3: no botão, o X já procura
    else if (grade && zone != Z_GRID) { dica(B_X, "Escolher"); dica(B_QUAD, "Buscar"); if (nVis || tab == TAB_LIB) dica(B_BOLA, nVis ? "Jogos" : "Consoles"); }
    else if (grade && g < 0) { dica(B_QUAD, "Buscar"); if (tab == TAB_LIB) dica(B_BOLA, "Consoles"); }
    else if (tab == TAB_JOGOS || tab == TAB_LIB) { if (!estanteOn()) dica(B_X, acaoJogo(g)); dica(B_TRI, "Opções"); dica(B_QUAD, "Buscar"); if (tab == TAB_LIB) dica(B_BOLA, "Consoles"); }
    else if (grade) { int a = primaryAction(g); dica(B_X, "Detalhes"); if (a != LUME_ACT_NONE) dica(B_TRI, actionLabel(a, g)); dica(B_QUAD, "Buscar"); dica(B_OPT, "Filtros"); }
    else if (tab == TAB_COMM && commEst == 2) { if (commAberta < 0) dica(B_X, "Abrir sala"); else { dica(B_X, "Escrever"); dica(B_BOLA, "Salas"); } dica(B_QUAD, "Atualizar"); }
#ifdef LUME_LINUX
    else if (tab == TAB_IPTV) iptvDicas();
    else if (tab == TAB_TV) dica(B_X, tvSel == TV_SPOTIFY ? "Ligar ou desligar" : "Abrir");
#endif
    else if (tab == TAB_SETTINGS) { int tp = nAj ? ajs[ajSel].tipo : AJ_OPCAO; if (tp == AJ_OPCAO) { dica(B_X, "Mudar"); dica(B_TRI, "Valor anterior"); } else if (tp != AJ_INFO) dica(B_X, "Abrir"); }
    if (grade && nVis) dica(B_L2R2, "Letras"); if (!emuModo) dica(B_L1R1, tab == TAB_IPTV && ivDentro ? "Seções" : "Abas"); else if (libLevel) dica(B_L1R1, "Sair do modo emulador"); dicasDesenha(MX(), SW - MX());
}
static void desenhaAviso() {
    if (toastMs <= 0) return;
    CAMADA_NOVA(); int w = imin(textW(LF_M24, toastMsg) + 64, imin(LARG(), 1200)), l = wrapText(LF_M24, 0, 0, toastMsg, T->texto, w - 60, 34, 2, false), h = l * 34 + 30, x = (SW - w) / 2, y = 124, g = gAlfa; gAlfa = imin(255, toastMs * 2);
    Col f = T->claro ? T->texto : T->chapa2, c = T->claro ? T->carvao : T->texto; fillRound(x, y, w, h, 32, f); if (!T->claro) strokeRound(x, y, w, h, 32, 2, T->linha);
    if (l < 2) drawTextC(LF_M24, SW / 2, textYCenter(LF_M24, y, h), toastMsg, c); else wrapText(LF_M24, SW / 2, y + 17, toastMsg, c, w - 60, 34, 2, true, 1); marcaControle(x, y, w, h, toastMsg); gAlfa = g;
}
static Img recentImg[12]; static int nRecent = 0;   // últimas capas que chegaram
static void desenhaSync() {
    bool er = syncMode == 3; int cx = SW / 2, bw = imin(900, LARG()), bx = cx - bw / 2, y = 470; float p = syncTotal > 0 ? (float)syncDone / syncTotal : 0; SB t; t.clear();
    drawMarca(cx - 34, 190, 76); drawTextC(LF_L58, cx, 300, er ? "Não deu para baixar as capas" : "Preparando a sua biblioteca", T->texto); wrapText(LF_R28, cx, 392, er ? "Confira a internet e tente de novo." : "O Lume está baixando as capas. Dá para continuar e deixar isso por trás.", T->apoio, LARG(), 40, 2, true, 1);
    barra(bx, y + 20, bw, 14, er ? 0 : p, T->brasa); if (syncTotal > 0) t.i(syncDone).s(" de ").i(syncTotal).s(syncTotal == 1 ? " capa" : " capas"); else t.s("Lendo a lista de jogos…"); if (syncFailed > 0) t.s("  •  ").i(syncFailed).s(" para tentar depois");
    drawText(LF_R24, bx, y + 50, t.b, T->texto); if (syncTotal > 0) { t.clear(); t.i((int)(p * 100 + .5f)).s("%"); drawTextR(LF_M24, bx + bw, y + 50, t.b, T->texto); } drawTextFitC(LF_R24, cx, y + 94, syncStatus, T->apoio, bw);
    int n = imin(nRecent, 8), x = cx - (n * 120 + (n - 1) * 18) / 2; for (int i = 0; i < n; i++, x += 138) drawImg(recentImg[(nRecent - n + i) % 12], x, 680, 12);
    dicasLimpa(); if (er) { dica(B_X, "Tentar de novo"); dica(B_BOLA, "Continuar sem capas"); } else dica(B_BOLA, "Continuar por trás"); dicasDesenha(MX(), SW - MX());
}
static void desenhaEspera(const char* t, const char* s) {
    float tom[3] = {(float)T->tom.r, (float)T->tom.g, (float)T->tom.b}; drawFundo(tom, false); drawMarca(SW / 2 - 43, 360, 96);
    drawTextFitC(LF_L58, SW / 2, 490, t ? t : "", T->texto, LARG()); if (s && *s) wrapText(LF_R28, SW / 2, 590, s, T->apoio, LARG(), 40, 3, true, 1);
}

// ---------------------------------------------------------------- quadro inteiro
static int janelaAberta() {    // qual aparece: a mesma ordem em que os botões são atendidos (lume_controle.h)
#ifdef LUME_LINUX
    if (remOn) return 1; if (wifiOn) return wifiTeclado ? 3 : 2; if (ctlOn) return 4; if (enOn) return 5;
    if (tab == TAB_IPTV && (ivJanListas || ivTeclado)) return 15;
#endif
    if (pairOn) return 6; if (acctOn) return 7; if (updOn) return 8; if (apgOn) return 14; if (emuPergunta) return 13; if (actMenu) return 9; if (modal) return 10; if (kbOn) return 11; if (avOn) return 12; return 0;
}
static void desenhaJanela(int q) {
    switch (q) {
#ifdef LUME_LINUX
        case 1: janelaRemoto(); break; case 2: case 3: janelaWifi(); break; case 4: janelaControles(); break; case 5: janelaEnergia(); break; case 15: iptvJanela(); break;
#endif
        case 6: janelaQr(); break; case 7: janelaConta(); break; case 8: janelaAtualiza(); break; case 9: janelaMenu(); break; case 10: janelaDetalhes(); break; case 11: janelaTeclado(); break; case 12: janelaAvatar(); break; case 13: janelaEmu(); break; case 14: janelaApagar(); break;
    }
}
static void desenhaTudo() {
    quadroN++; arteFeitas = 0; faltaArte = false; T = &TEMAS[settingVal("tema") ? 1 : 0]; quadroInicio(); 
#ifdef LUME_LINUX
    if (tab == TAB_IPTV && ivCheia) { desenhaIPTVCheia(); desenhaAviso(); quadroFim(); return; }   // tela cheia: só o vídeo
#endif
   desenhaFundo(); int q = janelaAberta();
    if ((syncMode == 1 || syncMode == 3) && q != 1) { desenhaSync(); desenhaAviso(); quadroFim(); return; }
    gAlfa = (int)(255 * entraA.v); gDy = fround((1 - entraA.v) * 18);
    if (tab == TAB_LIB && !libLevel) desenhaConsoles(); else if (estanteOn()) desenhaEstante(); else if (isGridTab(tab)) desenhaGrade(tab == TAB_LIB ? PL_NAME[SYS_PL[libSys]] : TAB_NAME[tab]);
    else if (tab == TAB_DOWNLOADS) desenhaDownloads(); else if (tab == TAB_COMM) desenhaComunidade();
#ifdef LUME_LINUX
    else if (tab == TAB_TV) desenhaTV();
    else if (tab == TAB_IPTV) desenhaIPTV();
#endif
    else desenhaAjustes();
    gAlfa = 255; gDy = 0;
#ifdef LUME_LINUX
    if (tab == TAB_IPTV && ivDentro) iptvTopo(); else   // modo TV: o topo é da TV (seções e busca), sem as abas do Lume
#endif
    desenhaTopo();
    desenhaDicas(); desenhaLetraGrande(); desenhaFiltros();
    if (q != janQual) { if (q) { animPoe(janA, 0); animVai(janA, 1, 220); } janQual = q; }
    if (q) desenhaJanela(q); desenhaAviso(); quadroFim();
}
