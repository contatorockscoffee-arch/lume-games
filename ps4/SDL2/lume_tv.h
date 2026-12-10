// Bartop: aba TV (Modo TV). Cartões para assistir (Netflix, Disney+, Prime Video, Max, YouTube), espelhar o celular
// (iPhone por AirPlay, Android pelo cabo ou sem fio), o Spotify e o navegador. Abrir um cartão pede ao app
// (LUME_ACT_TV) que feche o Lume e chame o /usr/bin/lume-tv; quando o programa termina, o Lume abre de novo.
// Só existe no Bartop (LUME_LINUX): no PS4 a aba não aparece. Incluído por lume_core.cpp.
#pragma once
#ifdef LUME_LINUX
static void ajusteAnda(int i, int d);   // lume_controle.h
struct TvCartao { const char* nome; const char* sub; const char* ajuda; int linha; };
// ids iguais aos de LUME_ACT_TV (main.cpp): 0..4 navegador, 5..7 espelhamento; 8 Spotify e 9 navegador ficam aqui
static const TvCartao TV_CARTOES[] = {
    {"Netflix", "Navegador", "Abre a Netflix em tela cheia. O analógico move o ponteiro e X clica. PS volta ao Lume.", 0},
    {"Disney+", "Navegador", "Abre o Disney+ em tela cheia. O analógico move o ponteiro e X clica. PS volta ao Lume.", 0},
    {"Prime Video", "Navegador", "Abre o Prime Video em tela cheia. O analógico move o ponteiro e X clica. PS volta ao Lume.", 0},
    {"Max", "Navegador", "Abre o Max em tela cheia. O analógico move o ponteiro e X clica. PS volta ao Lume.", 0},
    {"YouTube", "Versão para TV", "Abre o YouTube feito para TV: o direcional escolhe e X abre. PS volta ao Lume.", 0},
    {"iPhone", "AirPlay", "No iPhone: Central de Controle, Espelhar Tela, Lume Bartop. Na mesma rede Wi-Fi. PS volta ao Lume.", 1},
    {"Android", "Cabo USB", "Ligue a Depuração USB no celular e o cabo no Bartop. PS volta ao Lume.", 1},
    {"Android sem fio", "Wi-Fi", "Na primeira vez, ligue o cabo por alguns segundos; depois o Bartop conecta pelo Wi-Fi.", 1},
    {"Spotify", "", "O Bartop aparece como caixa de som no app do Spotify. No jogo, L1 + L2 + R1 + R2 + X + Bola abre o painel.", 2},
    {"Navegador", "", "O Google Chrome é baixado da internet na primeira vez (cerca de 110 MB). As senhas você digita no site.", 2},
};
enum { TV_SPOTIFY = 8, TV_NAVEGADOR = 9, TV_N = 10, TV_INSTALAR = 20 };
static int tvSel = 0;
static int tvNav = 0, tvNavPct = 0; static char tvNavVer[40] = "";   // navegador: 0 não instalado, 1 instalando, 2 instalado
void lume_tv_navegador(int estado, int pct, const char* versao) {
    char v[40]; scpy(v, sizeof v, versao ? versao : ""); int ig = 1; for (int k = 0; k < 40 && ig; k++) { if (v[k] != tvNavVer[k]) ig = 0; if (!v[k]) break; }
    if (estado == tvNav && pct == tvNavPct && ig) return;
    tvNav = estado; tvNavPct = pct; scpy(tvNavVer, sizeof tvNavVer, versao ? versao : ""); if (tab == TAB_TV) dirty = true;
}
int lume_tv_visivel(void) { return tab == TAB_TV; }
static int tvLinhaIni(int l) { for (int i = 0; i < TV_N; i++) if (TV_CARTOES[i].linha == l) return i; return 0; }
static int tvLinhaN(int l) { int n = 0; for (int i = 0; i < TV_N; i++) n += TV_CARTOES[i].linha == l; return n; }
static const char* tvSub(int i, SB& t) {
    t.clear();
    if (i == TV_SPOTIFY) return settingVal("spotify") ? "Ligado" : "Desligado";
    if (i == TV_NAVEGADOR) { if (tvNav == 2) t.s("Instalado ").s(tvNavVer); else if (tvNav == 1) t.s("Baixando ").i(tvNavPct).s("%"); else t.s("Instalar (110 MB)"); return t.b; }
    if (TV_CARTOES[i].linha == 0 && tvNav != 2) return "Instale o navegador";
    return TV_CARTOES[i].sub;
}
static void tvPress(int b) {
    int l = TV_CARTOES[tvSel].linha, ini = tvLinhaIni(l), n = tvLinhaN(l), k = tvSel - ini;
    if (b == LB_LEFT && k > 0) tvSel--;
    else if (b == LB_RIGHT && k < n - 1) tvSel++;
    else if ((b == LB_UP && l > 0) || (b == LB_DOWN && l < 2)) { int nl = l + (b == LB_DOWN ? 1 : -1); tvSel = tvLinhaIni(nl) + imin(k, tvLinhaN(nl) - 1); }
    else if (b == LB_CROSS) {
        if (tvSel == TV_SPOTIFY) { int i = setIdx("spotify"); if (i >= 0) { ajusteAnda(i, 1); toast(SETTINGS[i].value ? "Ligando o Spotify. O Lume reabre." : "Desligando o Spotify. O Lume reabre."); } return; }
        if (tvSel == TV_NAVEGADOR || (TV_CARTOES[tvSel].linha == 0 && tvNav != 2)) {
            if (tvNav == 2 && tvSel == TV_NAVEGADOR) { toast("O navegador já está instalado."); return; }
            if (tvNav == 1) { toast("O navegador está sendo baixado. Espere terminar."); return; }
            toast("Baixando o navegador. Pode continuar usando o Lume."); tvNav = 1; tvNavPct = 0; pushAction(LUME_ACT_TV, TV_INSTALAR); return;
        }
        pushAction(LUME_ACT_TV, tvSel);
    }
}
static void desenhaTV() {
    drawText(LF_L64, MX(), textYCenter(LF_L64, 120, 56), "TV", T->texto);
    static const char* const SECAO[3] = {"Assistir", "Espelhar o celular", "Música e navegador"};
    const int y0[3] = {190, 430, 650}, h = 180, g = estreita() ? 16 : 24;
    for (int l = 0; l < 3; l++) {
        drawText(LF_M24, MX() + 4, y0[l], SECAO[l], T->apoio);
        int n = tvLinhaN(l), ini = tvLinhaIni(l), w = (LARG() - g * (n - 1)) / n, hh = l == 0 ? h : h - 20;
        for (int k = 0; k < n; k++) {
            int i = ini + k, x = MX() + k * (w + g), y = y0[l] + 44; bool foco = i == tvSel; SB t;
            fillRound(x, y, w, hh, 24, foco ? (T->claro ? T->dica : T->chapa2) : T->chapa);
            drawTextFit(estreita() ? LF_M28 : LF_M36, x + 26, y + 30, TV_CARTOES[i].nome, T->texto, w - 52);
            const char* s = tvSub(i, t); bool ligado = (i == TV_SPOTIFY && settingVal("spotify")) || (i == TV_NAVEGADOR && tvNav == 2);
            drawTextFit(LF_R24, x + 26, y + hh - 58, s, ligado ? T->luz : T->apoio, w - 52);
            if (i == TV_NAVEGADOR && tvNav == 1) barra(x + 26, y + hh - 22, w - 52, 8, tvNavPct / 100.0f, T->brasa);
            marcaLinha(x, y, w, hh, TV_CARTOES[i].nome);
            if (foco) strokeRound(x - 4, y - 4, w + 8, hh + 8, 28, 4, T->luz);
        }
    }
    wrapText(LF_R24, MX() + 4, 878, TV_CARTOES[tvSel].ajuda, T->apoio, LARG() - 8, 34, 2, true);
}
#endif
