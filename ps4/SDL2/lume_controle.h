// O que cada botão faz em cada tela, e o movimento que acompanha o foco. Incluído por lume_core.cpp depois das telas.
// Regra das abas: só L1/R1 trocam de aba (ps4/COMPATIBILITY-CONTRACT.md). As janelas são atendidas na ordem de press().
#pragma once
#include "lume_som_menu.h"

static void rebuildFilters();
static void ensureVisible() { int l = sel / COLS; if (l < scrollRow) scrollRow = l; if (l >= scrollRow + ROWS) scrollRow = l - ROWS + 1; }
static void poeFoco() { zone = nVis ? Z_GRID : Z_FILTER; rowSel = chipSel(); secFocus = 0; }
static void setTab(int t) {
    if (isGridTab(tab)) { tabSel[tab] = sel; tabFilter[tab] = filterSel; }
    int old = tab; tab = normalizeTab(t); dirty = true; modal = false; kbOn = false; kbChat = false; flOn = false; letterFlashMs = 0; chipPrim = 0;
    if (old == tab) return;
#ifdef LUME_LINUX
    if (old == TAB_IPTV) iptvSaiu();   // saiu da TV ao vivo: o canal para
    if (tab == TAB_IPTV) iptvEntrou(old);   // a Bola na raiz da TV volta para esta aba
#endif
    trocouAba = true; searchQ[0] = 0;                              // a busca vale só para a aba em que foi feita
    if (old == TAB_LIB) { if (libLevel) tabSel[TAB_LIB] = 0; libLevel = 0; }      // voltar para Emuladores começa nos consoles
    if (tab == TAB_LIB) { rebuildCons(); rebuildFilters(); rebuildVisible(false); zone = Z_GRID; secFocus = 0; }
    else if (isGridTab(tab)) {
        filterSel = tabFilter[tab]; rebuildFilters(); rebuildVisible(false); sel = imin(tabSel[tab], imax(0, nVis - 1)); scrollRow = 0; ensureVisible(); poeFoco(); pedeJogos();
    } else zone = Z_LIST;
}
// Escolhe um console (ou Todos, Favoritos...) na fileira.
static void chipAplica(int i) {
    if (i < 0 || i >= chipN() || i == chipSel()) return;
    if (tab == TAB_LIB) { openConsole(sysOfPlat(filt[i + 1])); return; }
    if (tab == TAB_HOME) { if (storeSec() == SEC_GAMES) jogoSel = i; else { consSel = i + 1; consMask = 1ull << i; } }
    else if (tab == TAB_JOGOS) { filterSel = i; jogoFiltro = filt[i]; } else { filterSel = i + 1; romPlat = filt[filterSel]; }
    rebuildVisible(false); pedeJogos(); dirty = true;
}
static void secaoAplica(int s) { if (s == filterSel) return; filterSel = s; tipoSel = 0; chipPrim = 0; rebuildVisible(false); dirty = true; }
static void ordena(int m) { sortMode = m; rebuildVisible(true); }
static void ajusteMudou(int i) { settingsDirty = true; if (i == setIdx("emu_empty")) rebuildCons(); if (i == setIdx("grid") || i == setIdx("vista")) { applyGrid(); scrollRow = 0; ensureVisible(); if (zone == Z_SECTION || zone == Z_FILTER) poeFoco(); } }
static void ajusteAnda(int i, int d) { Setting& S = SETTINGS[i]; S.value = (S.value + d + S.n) % S.n; ajusteMudou(i); }
static void abreFiltros() { if (!isGridTab(tab) || (tab == TAB_LIB && !libLevel)) return; flOn = true; flSel = 0; flMonta(); }
static void procuraJogos() { pushAction(LUME_ACT_REFRESH_LIB, 0); toast("Procurando jogos novos nas pastas…"); }
static void apertaBotao(int op) { if (op == BO_BUSCAR) openKeyboard(); else if (op == BO_FILTROS) abreFiltros(); else procuraJogos(); }
static void abreDetalhes(int g) { modal = true; modalRep = g; modalOpt = groupPos(g); modalBtn = primaryAction(g) == LUME_ACT_NONE ? 2 : 0; }

static void filtrosPress(int b) {
    flMonta(); int op = flOp[flSel], d = b == LB_LEFT || b == LB_TRIANGLE ? -1 : 1;
    if (b == LB_CIRCLE || b == LB_OPTIONS) { flOn = false; return; }
    if (b == LB_UP) { if (flSel > 0) flSel--; return; }
    if (b == LB_DOWN) { if (flSel < nFl - 1) flSel++; return; }
    if (b != LB_CROSS && b != LB_LEFT && b != LB_RIGHT && b != LB_TRIANGLE) return;
    if (op >= FL_LIMPA) {
        if (b != LB_CROSS) return;
        if (op == FL_VER) { flOn = false; if (nVis) zone = Z_GRID; return; }
        sortMode = tipoSel = 0; searchQ[0] = 0; if (tab == TAB_JOGOS || (tab == TAB_HOME && storeSec() == SEC_GAMES)) chipAplica(0); rebuildVisible(false); toast("Filtros limpos"); return;
    }
    switch (op) {
        case FL_ORDEM: ordena((sortMode + d + NSORT) % NSORT); break;
        case FL_TIPO: tipoSel = (tipoSel + d + tipoN()) % tipoN(); rebuildVisible(false); break;
        case FL_CONSOLE: chipAplica((chipSel() + d + chipN()) % chipN()); break;
        case FL_VISTA: ajusteAnda(setIdx("vista"), 1); break;
        default: ajusteAnda(setIdx("grid"), d); break;
    }
}
static void menuPress(int b) {
    if (b == LB_CIRCLE) actMenu = false; else if (b == LB_UP) actSel = imax(0, actSel - 1); else if (b == LB_DOWN) actSel = imin(nActOpts - 1, actSel + 1);
    else if (b == LB_CROSS) {
        int a = actOpts[actSel], g = actGame; actMenu = false;
        switch (a) {
            case OP_DETALHES: abreDetalhes(g); break; case OP_FAV: favTroca(g); break; case OP_VISTA: ajusteAnda(setIdx("vista"), 1); break; case OP_FILTROS: abreFiltros(); break;
            case OP_VERJOGOS: openConsole(actSys); break; case OP_PROCURAR: procuraJogos(); break; case OP_VAZIOS: ajusteAnda(setIdx("emu_empty"), 1); break; case OP_APAGAR: apgOn = true; apgBtn = 1; apgGame = g; break; default: requestAction(a, g); break;
        }
    }
}
static void detalhesPress(int b) {
    int g = modalGameIndex(), n = groupSize(modalRep), pa = primaryAction(g), min = pa == LUME_ACT_NONE ? 1 : 0; if (modalBtn < min) modalBtn = min;
    if (b == LB_CIRCLE) modal = false;
    else if ((b == LB_UP || b == LB_DOWN) && n > 1) { modalOpt = (modalOpt + (b == LB_DOWN ? 1 : n - 1)) % n; modalBtn = primaryAction(modalGameIndex()) == LUME_ACT_NONE ? 1 : 0; }
    else if (b == LB_LEFT) modalBtn = imax(min, modalBtn - 1); else if (b == LB_RIGHT) modalBtn = imin(2, modalBtn + 1);
    else if (b == LB_TRIANGLE) requestAction(pa, g);
    else if (b == LB_CROSS) { if (modalBtn == 0) requestAction(pa, g); else if (modalBtn == 1) favTroca(g); else modal = false; }
}
static void ajustesPress(int b) {
    ajMonta(); const Ajuste a = ajs[ajSel];
    if (b == LB_UP) { int k = ajSel - 1; while (k > 0 && ajs[k].tipo == AJ_TITULO) k--; if (ajs[k].tipo != AJ_TITULO) ajSel = k; return; }
    if (b == LB_DOWN) { int k = ajSel + 1; while (k < nAj && ajs[k].tipo == AJ_TITULO) k++; if (k < nAj) ajSel = k; return; }
    if (a.tipo == AJ_OPCAO) { if (b == LB_CROSS || b == LB_RIGHT) ajusteAnda(a.i, 1); else if (b == LB_TRIANGLE || b == LB_LEFT) ajusteAnda(a.i, -1); return; }
    if (b != LB_CROSS) return;
    switch (a.tipo) {
        case AJ_PERFIL: if (!profLinked) pushAction(LUME_ACT_CLOUD, 0); else { avOn = true; avSel = profAvatar >= 0 && profAvatar < LUME_AVATAR_MAX ? profAvatar : 0; } break;
        case AJ_NUVEM: pushAction(LUME_ACT_CLOUD, cloudGameOf(a.i)); break;
#ifdef LUME_LINUX
        case AJ_CTL: ctlAbrir(); break; case AJ_WIFI: wifiAbrir(); break; case AJ_ENERGIA: enOn = true; enSel = 2; break;
#endif
        default: break;
    }
}
static void downloadsPress(int b) {
    int ord[256], n = dlOrder(ord), k = dlAcha(ord, n); if (!n) { if (b == LB_CROSS) setTab(TAB_LOJA); return; }
    if (b == LB_UP && k > 0) dlFoco = queue[ord[--k]].game; else if (b == LB_DOWN && k < n - 1) dlFoco = queue[ord[++k]].game;
    else if (b == LB_CROSS) { int a = primaryAction(dlFoco); if (dlCurto(a)) requestAction(a, dlFoco); else { actSys = -1; openActionMenu(dlFoco); } }
    else if (b == LB_TRIANGLE) { actSys = -1; openActionMenu(dlFoco); }
    dlSel = k;
}
// Janela do modo emulador. Entrar: solta a Loja; Pular: segue para a aba seguinte. Sair: carrega tudo de novo.
// "Apagar do disco?": Apagar manda LUME_ACT_APAGAR_ROM; Cancelar ou Bola fecham sem apagar.
static void apagarPress(int b) {
    if (b == LB_LEFT || b == LB_UP) apgBtn = 0; else if (b == LB_RIGHT || b == LB_DOWN) apgBtn = 1;
    else if (b == LB_CROSS && apgBtn == 0) { apgOn = false; pushAction(LUME_ACT_APAGAR_ROM, apgGame); }
    else if (b == LB_CROSS || b == LB_CIRCLE) apgOn = false;
}
static void emuPress(int b) {
    if (b == LB_LEFT || b == LB_UP) emuBtn = 0; else if (b == LB_RIGHT || b == LB_DOWN) emuBtn = 1;
    else if (b == LB_CROSS && emuBtn == 0) { emuPergunta = false; emuModo = !emuSaindo; pushAction(LUME_ACT_EMU_MODO, emuModo ? 1 : 0); setTab(emuModo ? TAB_LIB : TAB_JOGOS); }
    else if (b == LB_CROSS || b == LB_CIRCLE) { emuPergunta = false; if (!emuSaindo) setTab(navTabStep(TAB_LIB, emuDir)); }
}
static void consolesPress(int b) {
    conLayout(); if (b == LB_SQUARE) { procuraJogos(); return; }
    if (!emuBannerVisivel()) emuBanner = false;
    if (b == LB_OPTIONS && emuBannerVisivel()) { emuBanner = false; emuModo = true; pushAction(LUME_ACT_EMU_MODO, 1); setTab(TAB_LIB); return; }   // 2.6.9: botão direto
    if (emuBanner) {   // banner do modo emulador: X entra; seta para cima ou Bola volta para os consoles
        if (b == LB_CROSS) { emuBanner = false; emuModo = true; pushAction(LUME_ACT_EMU_MODO, 1); setTab(TAB_LIB); }
        else if (b == LB_UP || b == LB_CIRCLE) { emuBanner = false; if (!nCon) zone = Z_SECTION; }
        return;
    }
    if (zone == Z_SECTION) { if (b == LB_CROSS) procuraJogos(); else if ((b == LB_DOWN || b == LB_CIRCLE) && nCon) zone = Z_GRID; else if (b == LB_DOWN && emuBannerVisivel()) emuBanner = true; return; }
    int c = conSel % CON_COLS;
    if (b == LB_LEFT && c > 0) conSel--; else if (b == LB_RIGHT && c < CON_COLS - 1 && conSel + 1 < nCon) conSel++;
    else if (b == LB_UP) { if (conSel >= CON_COLS) conSel -= CON_COLS; else { zone = Z_SECTION; secFocus = 0; } }
    else if (b == LB_DOWN) { if (conSel + CON_COLS < nCon) conSel += CON_COLS; else if (conSel / CON_COLS < (nCon - 1) / CON_COLS) conSel = nCon - 1; else if (emuBannerVisivel()) emuBanner = true; }
    else if (b == LB_CROSS && nCon) { int s = conList[conSel]; if (sysCount[s]) openConsole(s); else toast("Coloque os jogos em /data/lume/roms/", SYS_FOLDER[s]); }
    else if (b == LB_TRIANGLE && nCon) menuConsole(conList[conSel]);
    else if (b == LB_CIRCLE && emuModo) { emuPergunta = emuSaindo = true; emuBtn = 0; }
}
static void gradePress(int b) {     // Jogos, Loja e os jogos de um console
    bool est = estanteOn(), joga = tab == TAB_JOGOS || tab == TAB_LIB;
    if (b == LB_SQUARE) { openKeyboard(); return; }
    if (b == LB_OPTIONS) { abreFiltros(); return; }
    if (b == LB_L2 || b == LB_R2) { jumpLetter(b == LB_R2 ? 1 : -1); return; }
    if (zone == Z_SECTION) {          // linha do título: seções (que já trocam ao passar) e botões
        int ns = nSecao(), n = ns + nBotao();
        if (b == LB_LEFT && secFocus > 0) { secFocus--; if (secFocus < ns) secaoAplica(secFocus + 1); } else if (b == LB_RIGHT && secFocus < n - 1) { secFocus++; if (secFocus < ns) secaoAplica(secFocus + 1); }
        else if (b == LB_CROSS && secFocus >= ns) apertaBotao(botaoOp(secFocus - ns));
        else if (b == LB_DOWN || b == LB_CROSS) { if (chipN()) { zone = Z_FILTER; rowSel = chipSel(); } else if (nVis) zone = Z_GRID; }
        else if (b == LB_CIRCLE) { if (nVis) zone = Z_GRID; else if (tab == TAB_LIB) closeConsole(); }
        return;
    }
    if (zone == Z_FILTER) {           // fileira de consoles; na estante, os botões ficam no fim dela
        int nc = chipN(), n = nc + (est ? nBotao() : 0); rowSel = iclamp(rowSel, 0, imax(0, n - 1));
        if (b == LB_LEFT) rowSel = imax(0, rowSel - 1); else if (b == LB_RIGHT) rowSel = imin(imax(0, n - 1), rowSel + 1);
        else if (b == LB_UP) { if (!est) { zone = Z_SECTION; secFocus = nSecao() ? filterSel - 1 : 0; } }
        else if (b == LB_DOWN) { if (nVis) zone = Z_GRID; } else if (b == LB_CIRCLE) { if (nVis) zone = Z_GRID; else if (tab == TAB_LIB) closeConsole(); }
        else if (b == LB_CROSS || b == LB_TRIANGLE) {
            if (rowSel >= nc) { if (b == LB_CROSS) apertaBotao(botaoOp(rowSel - nc)); }
            else if (tab == TAB_JOGOS && !nVis && rowSel == 0 && chipSel() == 0 && !searchQ[0] && !esperaJogos()) setTab(TAB_LOJA);      // "Nenhum jogo ainda": Ir para a Loja
            else { chipAplica(rowSel); if (nVis) zone = Z_GRID; }
        }
        return;
    }
    if (!nVis) { poeFoco(); return; }
    if (est) { if (b == LB_LEFT) { if (sel > 0) sel--; } else if (b == LB_RIGHT) { if (sel < nVis - 1) sel++; } else if (b == LB_UP || b == LB_CIRCLE) { zone = Z_FILTER; rowSel = chipSel(); } }
    else if (b == LB_LEFT) { if (sel % COLS > 0) sel--; } else if (b == LB_RIGHT) { if (sel % COLS < COLS - 1 && sel + 1 < nVis) sel++; }
    else if (b == LB_UP) { if (sel >= COLS) sel -= COLS; else if (chipN()) { zone = Z_FILTER; rowSel = chipSel(); } else { zone = Z_SECTION; secFocus = nSecao() ? filterSel - 1 : 0; } }
    else if (b == LB_DOWN) { if (sel + COLS < nVis) sel += COLS; else if (sel / COLS < (nVis - 1) / COLS) sel = nVis - 1; }
    else if (b == LB_CIRCLE) { if (tab == TAB_LIB) { closeConsole(); return; } zone = chipN() ? Z_FILTER : Z_SECTION; rowSel = chipSel(); secFocus = nSecao() ? filterSel - 1 : 0; }
    int g = vis[sel], a = primaryAction(g);
    if (joga) { if (b == LB_CROSS) { if (a == LUME_ACT_NONE) abreDetalhes(g); else requestAction(a, g); } else if (b == LB_TRIANGLE) menuJogo(g); }
    else if (b == LB_CROSS) abreDetalhes(g);
    else if (b == LB_TRIANGLE) { if (a == LUME_ACT_NONE || a == LUME_ACT_CANCEL) { int q = queueFind(g); toast(games[g].title, q >= 0 && dlBusy(queue[q].state) ? " já está na fila" : " já está instalado"); } else requestAction(a, g); }
    ensureVisible();
}
static void press(int b) {
    dirty = true;
#ifdef LUME_LINUX
    if (remOn) {   // começa em Recusar: apertar Cruz sem ler não autoriza ninguém
        if (b == LB_LEFT || b == LB_UP) remBtn = 0; else if (b == LB_RIGHT || b == LB_DOWN) remBtn = 1;
        else if (b == LB_CROSS || b == LB_CIRCLE) { remOn = false; pushAction(LUME_ACT_CLOUD, b == LB_CROSS && remBtn == 0 ? 7 : 8); }
        return;
    }
#endif
    if (syncMode == 1) { if (b == LB_CIRCLE) syncReq = 1; return; }
    if (syncMode == 3) { if (b == LB_CROSS) syncReq = 2; else if (b == LB_CIRCLE) syncReq = 1; return; }
#ifdef LUME_LINUX
    if (wifiOn) { wifiPress(b); return; }
    if (ctlOn) { ctlPress(b); return; }
    if (enOn) { enPress(b); return; }
    if (acctOn && !pairOn && b == LB_TRIANGLE) { wifiAbrir(); return; }   // sem internet não dá para entrar na conta: o Wi-Fi abre daqui
#endif
    if (pairOn) { if (b == LB_CIRCLE) { pairOn = false; pushAction(LUME_ACT_PAIR_CANCEL, 0); } return; }
    if (acctOn) { if (b == LB_CROSS) { acctOn = false; pushAction(LUME_ACT_CLOUD, 0); } return; }      // conta obrigatória: não há opção de ignorar
    if (updOn) {   // atualização baixada: Cruz confirma o botão em foco; Círculo deixa para depois
        if (b == LB_LEFT || b == LB_UP) updBtn = 0; else if (b == LB_RIGHT || b == LB_DOWN) updBtn = 1;
        else if (b == LB_CROSS && updBtn == 0) { updOn = false; pushAction(LUME_ACT_CLOUD, 6); }
#ifdef LUME_LINUX
        else if ((b == LB_CROSS || b == LB_CIRCLE) && updReinicia) { updOn = false; toast("Tudo bem. A versão nova entra na próxima vez que o Bartop ligar."); }
#endif
        else if (b == LB_CROSS || b == LB_CIRCLE) { updOn = false; toast("Tudo bem. Para instalar depois: Ajustes, Atualizações do Lume."); }
        return;
    }
    if (apgOn) { apagarPress(b); return; }
    if (emuPergunta) { emuPress(b); return; }
#ifdef LUME_LINUX
    if (iptvPegaTudo()) { iptvPress(b); return; }   // TV ao vivo em tela cheia, teclado ou listas: L1/R1 ficam com ela
#endif
    if (b == LB_L1 || b == LB_R1) {
        actMenu = false; modal = false; kbOn = false; kbChat = false; avOn = false; flOn = false; int d = b == LB_R1 ? 1 : -1, nova = navTabStep(tab, d);
        if (emuModo) emuPergunta = emuSaindo = true, emuBtn = 0;                       // tela única: L1/R1 perguntam se é para sair
        else if (MODO_EMU && nova == TAB_LIB) { emuBanner = false; setTab(nova); }   // 2.6.8: a aba abre normal; o banner do fim leva ao modo emulador
        else setTab(nova);
        return;
    }
    if (actMenu) { menuPress(b); return; }
    if (modal) { detalhesPress(b); return; }
    if (kbOn) { kbPress(b); return; }
    if (avOn) {
        if (b == LB_LEFT && avSel % 8 > 0) avSel--; else if (b == LB_RIGHT && avSel % 8 < 7) avSel++; else if (b == LB_UP && avSel >= 8) avSel -= 8; else if (b == LB_DOWN && avSel + 8 < LUME_AVATAR_MAX) avSel += 8;
        else if (b == LB_CROSS) { avOn = false; profAvatar = avSel; pushAction(LUME_ACT_PROFILE, avSel); toast("Avatar escolhido: ", AV_NAME[avSel]); } else if (b == LB_CIRCLE) avOn = false;
        return;
    }
    if (flOn) { filtrosPress(b); return; }
    if (tab == TAB_COMM) commPress(b); else if (tab == TAB_DOWNLOADS) downloadsPress(b); else if (tab == TAB_SETTINGS) ajustesPress(b);
#ifdef LUME_LINUX
    else if (tab == TAB_TV) tvPress(b);
    else if (tab == TAB_IPTV) iptvPress(b);
#endif
    else if (tab == TAB_LIB && !libLevel) consolesPress(b); else gradePress(b);
}

// ---------------------------------------------------------------- som de cada toque: compara o foco antes e depois
static u64 focoSoma() {
    int v[] = {tab, zone, sel, rowSel, secFocus, conSel, libLevel, libSys, dlFoco, ajSel, filterSel, sortMode, tipoSel, jogoSel, consSel, modal, modalBtn, modalOpt, actMenu, actSel, kbOn, kbRow, kbCol, slen(searchQ), slen(commTexto), avOn, avSel,
               flOn, flSel, updOn, updBtn, emuModo, emuPergunta, emuBtn, apgOn, apgBtn, pairOn, acctOn, commSel, commAberta, commRolagem, nAct, syncReq, nFav,
#ifdef LUME_LINUX
               remOn, remBtn, wifiOn, wifiTeclado, wifiSel, wifiRow, wifiCol, wifiPag, slen(wifiSenha), ctlOn, ctlSel, enOn, enSel,
               ivZona, ivGrupo, ivCanal, ivCheia, ivJanListas, ivTeclado, ivTRow, ivTCol, ivTPag, ivListaSel, ivConfirma, slen(ivTexto),
#endif
               };
    u64 h = 17; for (int x : v) h = mistura(h, (u32)x); for (int i = 0; i < NSET; i++) h = mistura(h, SETTINGS[i].value); return h;
}
static void aperta(int b) {
    u64 a = focoSoma(); int aba = tab; press(b); bool mudou = focoSoma() != a, dir = b >= LB_UP && b <= LB_RIGHT;
    pedeSom(tab != aba ? LSM_ABA : !mudou ? (dir ? LSM_LIMITE : -1) : dir || b == LB_L2 || b == LB_R2 ? LSM_MOVER : b == LB_CIRCLE ? LSM_VOLTAR : LSM_CONFIRMAR); if (sons[nSom - 1] < 0) nSom--;
}

// ---------------------------------------------------------------- movimento: acompanha o foco, sempre pelo tempo
static int focoUlt = -1; static unsigned stampUlt = 0;
static void acompanha() {
    bool grade = isGridTab(tab) && !(tab == TAB_LIB && !libLevel); int f = grade ? (nVis ? sel : -1) : tab == TAB_LIB ? 1000000 + conSel : -2;
    bool refeita = stampUlt != visStamp || trocouAba; if (refeita) { stampUlt = visStamp; if (grade) { estante.p = (float)sel; estante.v = 0; rolaGrade.p = (float)scrollRow; rolaGrade.v = 0; } }
    if (trocouAba) { trocouAba = false; animPoe(entraA, 0); animVai(entraA, 1, 320); rolaCon.p = rolaConAlvo; rolaCon.v = 0; }
    if (f != focoUlt || refeita) {
        bool mesma = focoUlt >= 0 && f >= 0 && !refeita; focoAntes = mesma ? focoUlt : -1; focoUlt = f;
        if (mesma) { animPoe(focoA, 0); animVai(focoA, 1, 160); animPoe(textoA, 0); animVai(textoA, 1, 300); animPoe(brilhoA, 0); animVai(brilhoA, 1, 620); } else { animPoe(focoA, 1); animPoe(textoA, 1); }
    }
    if (fabs_(estante.p - sel) > 8) estante.p = sel + (estante.p < sel ? -5.f : 5.f);       // salto de letra: só o fim do caminho aparece
    if (fabs_(rolaGrade.p - scrollRow) > 5) rolaGrade.p = scrollRow + (rolaGrade.p < scrollRow ? -2.f : 2.f);
    conLayout(); { int l = conSel / CON_COLS, v = conLinhas(), r = (int)rolaConAlvo; if (l < r) r = l; if (l >= r + v) r = l - v + 1; rolaConAlvo = (float)iclamp(r, 0, imax(0, (nCon + CON_COLS - 1) / CON_COLS - v)); }
    auto mostra = [](float& alvo, int topo, int alt, int folga, int vista, int total) { if (topo - folga < alvo) alvo = (float)(topo - folga); if (topo + alt + 8 > alvo + vista) alvo = (float)(topo + alt + 8 - vista); alvo = fclamp(alvo, 0, (float)imax(0, total - vista)); };
    if (tab == TAB_DOWNLOADS && nQueue) { int ord[256], n = dlOrder(ord), k = dlAcha(ord, n); mostra(rolaDlAlvo, dlTopo(ord, k), DL_H, DL_TIT, CORPO_FIM - DL_Y0, dlTopo(ord, n - 1) + DL_H + 8); } else rolaDlAlvo = 0;
    if (tab == TAB_SETTINGS) { ajMonta(); mostra(rolaAjAlvo, ajTopo(ajSel), AJ_H, AJ_TIT, AJ_Y1 - AJ_Y0, ajTopo(nAj)); }
    // cor do fundo: a do jogo em foco, quando o foco para (trocar a cor refaz a tela inteira); capa que ainda não chegou mantém a atual
    float alvo[3] = {(float)T->tom.r, (float)T->tom.g, (float)T->tom.b}; bool muda = !grade || focoA.t >= focoA.dur;
    if (grade && nVis) { u32 c = games[vis[imin(sel, nVis - 1)]].tom; if (c) { alvo[0] = (c >> 16) & 255; alvo[1] = (c >> 8) & 255; alvo[2] = c & 255; } else if (games[vis[imin(sel, nVis - 1)]].key[0]) muda = false; }
    if (!tomTem) { tomTem = true; for (int c = 0; c < 3; c++) tomAgora[c] = tomPara[c] = tomDe[c] = alvo[c]; }
    if (muda && (alvo[0] != tomPara[0] || alvo[1] != tomPara[1] || alvo[2] != tomPara[2])) { for (int c = 0; c < 3; c++) { tomDe[c] = tomAgora[c]; tomPara[c] = alvo[c]; } animPoe(tomA, 0); animVai(tomA, 1, nivel >= 3 ? 0 : grade ? 200 : 520); if (nivel >= 3) for (int c = 0; c < 3; c++) tomAgora[c] = alvo[c]; }
}
static bool anda(int dt) {       // devolve se algo ainda está em movimento
    bool m = false; Anim* as[] = {&entraA, &focoA, &textoA, &pilX, &pilW, &janA, &brilhoA, &gavetaA}; animVai(gavetaA, flOn ? 1.f : 0.f, 240); for (Anim* a : as) m |= animAnda(*a, dt);
    m |= molaAnda(estante, (float)sel, dt); m |= molaAnda(rolaGrade, (float)scrollRow, dt); m |= molaAnda(rolaCon, rolaConAlvo, dt); m |= molaAnda(rolaDl, rolaDlAlvo, dt, 190, .3f); m |= molaAnda(rolaAj, rolaAjAlvo, dt, 190, .3f);
    if (animAnda(tomA, dt)) { m = true; float q = tomA.t >= tomA.dur ? 1 : (int)(tomA.v * 8) / 8.f;   // 8 passos: cada um refaz a tela inteira
        for (int c = 0; c < 3; c++) tomAgora[c] = tomDe[c] + (tomPara[c] - tomDe[c]) * q; }
    if (settingVal("fundo")) {
        if (estanteOn()) m |= molaAnda(paralaxe, (float)(sel % 5 - 2) * .5f, dt, 24.f, .004f);
        if (nivel < 1 && !isGridTab(tab)) { simbMs += dt;   // 2.6.4: nas grades os símbolos param (redesenhavam a tela 30x por segundo)
            if (simbMs >= 33) { simbMs = 0; for (int k = 0; k < 4; k++) { simbVez = (simbVez + 1) % 12; if (simbPronto) simbPinta(simbVez); } m = true; } }
    }
    return m;
}
