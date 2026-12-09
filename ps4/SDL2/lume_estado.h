// O que as telas e os controles dividem: favoritos, espera dos jogos, menu de opções e sons pedidos. Incluído por lume_core.cpp.
#pragma once

static bool faltaArte = false;                 // sobrou capa para preparar no próximo quadro
static Masc qrM = {0, 0, 0, 0};                // QR code pronto, num desenho só

// ---------------------------------------------------------------- favoritos
// Guardados por um número do jogo (console + arquivo, código do título ou endereço): a lista continua valendo se o catálogo mudar,
// e a ROM da Loja e a já baixada são o mesmo favorito.
enum { FAV_MAX = 4096 };
static u64 favs[FAV_MAX]; static int nFav = 0; static bool favSujo = false;
static u64 favChave(int i) {
    const Game& g = games[i]; u64 h = 1469598103934665603ull; auto poe = [&](const char* s) { for (; s && *s; s++) { h ^= (u8)*s; h *= 1099511628211ull; } h ^= '/'; h *= 1099511628211ull; };
    if (g.rom || g.romDl) {
        const char *p = g.rom ? g.path : g.file, *b = p; for (const char* q = p; q && *q; q++) if (*q == '/') b = q + 1;
        poe(g.sys >= 0 && g.sys < nSys ? SYS_FOLDER[g.sys] : ""); poe(b && *b ? b : g.title);
    } else if (g.titleId && *g.titleId) { char id[24]; int n = 0; for (const char* q = g.titleId; *q && *q != '_' && n < 23; q++) id[n++] = *q; id[n] = 0; poe("pkg"); poe(id); }
    else { poe("url"); poe(g.sourceUrl); }
    return h;
}
static int favAcha(u64 k) { for (int i = 0; i < nFav; i++) if (favs[i] == k) return i; return -1; }
static bool ehFavorito(int i) { return nFav && i >= 0 && i < nGames && favAcha(favChave(i)) >= 0; }
static void favTroca(int i) {
    if (i < 0 || i >= nGames) return; u64 k = favChave(i); int p = favAcha(k);
    if (p >= 0) { favs[p] = favs[--nFav]; toast("Saiu dos favoritos"); } else if (nFav < FAV_MAX) { favs[nFav++] = k; toast("Entrou nos favoritos"); } else { toast("A lista de favoritos está cheia"); return; }
    favSujo = true; if (tab == TAB_JOGOS && filterSel > 0 && filt[filterSel] == FILT_FAV) { int s = sel; rebuildVisible(false); sel = iclamp(s, 0, imax(0, nVis - 1)); }
}

// ---------------------------------------------------------------- jogos sob demanda
// Jogos (Todos, Favoritos) precisa de todos os consoles; um console precisa só dele. O app lê as pastas e avisa com lume_console_loaded.
enum { TODOS_LIMITE = 6000 };      // biblioteca maior que isto abre no console com mais jogos, para não ler tudo ao ligar
static int jogoFiltro = -1;        // filtro escolhido em Jogos (valor de filt[]): a posição dele muda com a quantidade de jogos
static bool jogosComecou = false;
static int totalJogos() { int t = 0; for (int s = 0; s < nSys; s++) if (SYS_CORE[s]) t += sysTotal[s]; return t; }
static int precisaSys() {
    if (!libLazy) return -1;
    if (tab == TAB_LIB) return libLevel ? libSys : -1;
    if (tab != TAB_JOGOS) return -1;
    int f = filterSel > 0 && filterSel < NFILTER ? filt[filterSel] : -1;
    if (f == FILT_FAV) return nFav ? (int)LUME_SYS_MAX : -1;
    return f == -1 ? (int)LUME_SYS_MAX : f >= PL_RETRO0 ? sysOfPlat(f) : -1;
}
static bool esperaJogos() {
    int s = precisaSys(); if (s < 0 || loadedSys == LUME_SYS_MAX || loadedSys == s) return false;
    return s == LUME_SYS_MAX ? totalJogos() > 0 : sysTotal[s] > 0;
}
static void pedeJogos() {
    if (tab == TAB_JOGOS && libLazy && !jogosComecou && totalJogos() > 0) {
        jogosComecou = true; if (totalJogos() > TODOS_LIMITE && filterSel == 0) for (int i = 1; i < NFILTER; i++) if (filt[i] >= PL_RETRO0) { filterSel = i; jogoFiltro = filt[i]; rebuildVisible(false); break; }
    }
    int s = precisaSys(); if (!esperaJogos() || pedindoSys == s) return;
    pedindoSys = s; pushAction(LUME_ACT_CONSOLE_OPEN, s); dirty = true;
}

// ---------------------------------------------------------------- menu de opções (jogo, console ou download)
enum { OP_DETALHES = 100, OP_FAV, OP_VISTA, OP_FILTROS, OP_VERJOGOS, OP_PROCURAR, OP_VAZIOS, OP_APAGAR };      // as outras são LUME_ACT_*
static int actSys = -1;            // console do menu, ou -1
static const char* opcaoNome(int a) {
    switch (a) {
        case OP_DETALHES: return "Detalhes"; case OP_FAV: return ehFavorito(actGame) ? "Tirar dos favoritos" : "Favoritar"; case OP_VISTA: return settingVal("vista") ? "Ver na estante" : "Ver em grade";
        case OP_FILTROS: return "Ordem e filtros"; case OP_VERJOGOS: return "Ver os jogos"; case OP_PROCURAR: return "Procurar jogos novos"; case OP_VAZIOS: return settingVal("emu_empty") ? "Esconder consoles sem jogos" : "Mostrar todos os consoles";
        case OP_APAGAR: return "Apagar do disco";
        case LUME_ACT_NONE: return "Voltar"; default: return actionLabel(a, actGame);
    }
}
static void menuJogo(int g) {
    actGame = g; actSys = -1; actSel = nActOpts = 0; int a = primaryAction(g); if (a != LUME_ACT_NONE) actOpts[nActOpts++] = a;
    actOpts[nActOpts++] = OP_DETALHES; actOpts[nActOpts++] = OP_FAV; if (tab == TAB_JOGOS) actOpts[nActOpts++] = OP_VISTA; actOpts[nActOpts++] = OP_FILTROS;
    int q = games[g].rom ? -1 : queueFind(g); if (q >= 0 && (queue[q].state == LUME_DL_DONE || queue[q].onDisk)) actOpts[nActOpts++] = LUME_ACT_DELETE_PKG;
    if (games[g].rom && games[g].path && games[g].path[0]) actOpts[nActOpts++] = OP_APAGAR;   // 2.6.4: ROM da biblioteca: apaga o arquivo (pergunta antes)
    actOpts[nActOpts++] = LUME_ACT_NONE; actMenu = true;
}
static void menuConsole(int s) {
    actGame = -1; actSys = s; actSel = nActOpts = 0; if (sysCount[s]) actOpts[nActOpts++] = OP_VERJOGOS; actOpts[nActOpts++] = OP_PROCURAR; actOpts[nActOpts++] = OP_VAZIOS; actOpts[nActOpts++] = LUME_ACT_NONE; actMenu = true;
}

// ---------------------------------------------------------------- sons pedidos (o app toca: lume_take_sound)
static int sons[8], nSom = 0; static bool trocouAba = false;
static void pedeSom(int s) { if (nSom < 8) sons[nSom++] = s; }
