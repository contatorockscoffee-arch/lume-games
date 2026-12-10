// Bartop: aba TV ao vivo (listas de canais M3U). Três colunas: grupos (com Todos, Favoritos e Vistos por último),
// canais com a logo e, à direita, a prévia do canal em foco, que começa a tocar depois de 1 s parado nele.
// X abre em tela cheia: cima e baixo trocam de canal, com a faixa do nome e da logo; Bola volta para a lista.
// Quadrado busca, Triângulo favorita, OPTIONS gerencia as listas. As listas, as logos e o tocador ficam em
// linux/app/compat/lume_iptv.cpp. Só existe no Bartop (LUME_LINUX). Incluído por lume_core.cpp.
#pragma once
#ifdef LUME_LINUX
#include "../../linux/app/compat/lume_iptv.h"
#include <algorithm>
#include <string.h>
#include <string>
#include <unordered_map>
#include <vector>

static float jv();   // lume_janelas.h
struct IvGrupo { std::string nome; int n, tipo; };   // tipo: 0 grupo da lista, 1 todos, 2 favoritos, 3 vistos, 4 busca
enum { IVG_LISTA, IVG_TODOS, IVG_FAV, IVG_VISTOS, IVG_BUSCA };
static std::vector<IvGrupo> ivGrupos; static std::vector<int> ivVis;   // ivVis: canais do grupo escolhido (índices em lume_iptv_canais)
static std::unordered_map<std::string, int> ivPorUrl;                   // endereço -> primeiro canal com ele (favoritos e vistos)
static int ivZona = 1, ivGrupo = 0, ivCanal = 0, ivTopoG = 0, ivTopoC = 0; static uint32_t ivVer = 0, ivLogosVer = 0;
static char ivBusca[100] = ""; static bool ivCheia = false, ivJanListas = false, ivTeclado = false, ivTecEndereco = false;
static int ivFaixaMs = 0, ivParadoMs = 0, ivEstado = LUME_IPTV_PARADO, ivListaSel = 0, ivConfirma = -1, ivTRow = 1, ivTCol = 0, ivTPag = 0;
static char ivTexto[600] = "", ivAviso[200] = ""; static std::string ivTocando; static int ivTocandoCanal = -1;
static Img ivVideo = {0, 0, 0, 0, false}; static uint32_t ivVideoVer = 0;
static std::unordered_map<std::string, Img> ivLogos;

int lume_iptv_aba(void) { return tab == TAB_IPTV; }

// ---------------------------------------------------------------- canais visíveis
static unsigned ivDobra(const char*& s) {   // letra minúscula e sem acento (Latin-1 em UTF-8); o resto passa igual
    unsigned char c = (unsigned char)*s++;
    if (c >= 'A' && c <= 'Z') return c + 32;
    if (c == 0xC3 && *s) {
        unsigned char d = (unsigned char)*s++;
        static const char M[] = "aaaaaaaceeeeiiiidnooooo/ouuuuyty";   // 0x80..0x9F e 0xA0..0xBF dão a mesma letra
        return (unsigned)(d >= 0x80 && d <= 0xBF ? M[(d - 0x80) & 31] : d);
    }
    return c;
}
static bool ivContem(const std::string& nome, const char* q) {
    if (!*q) return true;
    for (const char* a = nome.c_str(); *a; ) {
        const char* p = a; const char* k = q; const char* a2 = a; ivDobra(a2);
        while (*p && *k) { const char* kk = k; if (ivDobra(p) != ivDobra(kk)) break; k = kk; }
        if (!*k) return true; a = a2;
    }
    return false;
}
static void ivMontaGrupos() {
    const std::vector<LumeCanal>& C = lume_iptv_canais(); std::string antes = ivGrupo < (int)ivGrupos.size() ? ivGrupos[ivGrupo].nome : "";
    int tipoAntes = ivGrupo < (int)ivGrupos.size() ? ivGrupos[ivGrupo].tipo : IVG_TODOS;
    ivGrupos.clear(); ivPorUrl.clear(); std::unordered_map<std::string, int> idx;
    int nFav = 0, nVis = 0, nBusca = 0;
    for (int i = 0; i < (int)C.size(); i++) {
        if (ivPorUrl.emplace(C[i].url, i).second && lume_iptv_favorito(C[i].url)) nFav++;
        if (ivBusca[0] && ivContem(C[i].nome, ivBusca)) nBusca++;
    }
    for (const std::string& u : lume_iptv_vistos()) nVis += ivPorUrl.count(u) ? 1 : 0;
    if (ivBusca[0]) { SB t; t.clear(); t.s("Busca: ").s(ivBusca); ivGrupos.push_back({t.b, nBusca, IVG_BUSCA}); }
    ivGrupos.push_back({"Todos os canais", (int)C.size(), IVG_TODOS}); ivGrupos.push_back({"Favoritos", nFav, IVG_FAV}); ivGrupos.push_back({"Vistos por último", nVis, IVG_VISTOS});
    for (const LumeCanal& c : C) { auto r = idx.emplace(c.grupo, (int)ivGrupos.size()); if (r.second) ivGrupos.push_back({c.grupo, 0, IVG_LISTA}); ivGrupos[r.first->second].n++; }
    ivGrupo = 0;
    for (int i = 0; i < (int)ivGrupos.size(); i++) if (ivGrupos[i].tipo == tipoAntes && (tipoAntes != IVG_LISTA || ivGrupos[i].nome == antes)) { ivGrupo = i; break; }
    if (ivBusca[0]) ivGrupo = 0;
}
static void ivMontaCanais() {
    const std::vector<LumeCanal>& C = lume_iptv_canais(); ivVis.clear(); if (ivGrupos.empty()) return;
    const IvGrupo& g = ivGrupos[iclamp(ivGrupo, 0, (int)ivGrupos.size() - 1)];
    if (g.tipo == IVG_VISTOS) { for (const std::string& u : lume_iptv_vistos()) { auto f = ivPorUrl.find(u); if (f != ivPorUrl.end()) ivVis.push_back(f->second); } return; }
    if (g.tipo == IVG_FAV) { for (auto& f : ivPorUrl) if (lume_iptv_favorito(f.first)) ivVis.push_back(f.second); std::sort(ivVis.begin(), ivVis.end()); return; }
    for (int i = 0; i < (int)C.size(); i++)
        if (g.tipo == IVG_TODOS || (g.tipo == IVG_BUSCA && ivContem(C[i].nome, ivBusca)) || (g.tipo == IVG_LISTA && C[i].grupo == g.nome)) ivVis.push_back(i);
}
static void ivRemonta(bool manterCanal) {
    // ivVis pode ser da lista anterior (os canais acabaram de mudar): o foco volta pelo canal que está tocando
    const std::vector<LumeCanal>& C0 = lume_iptv_canais(); int antes = ivCanal;
    std::string url = !ivTocando.empty() ? ivTocando : ivCanal < (int)ivVis.size() && ivVis[ivCanal] < (int)C0.size() ? C0[ivVis[ivCanal]].url : "";
    ivMontaGrupos(); ivMontaCanais(); int novo = manterCanal ? imax(0, imin(antes, (int)ivVis.size() - 1)) : 0;
    if (manterCanal) for (int i = 0; i < (int)ivVis.size(); i++) if (lume_iptv_canais()[ivVis[i]].url == url) { novo = i; break; }
    ivCanal = novo; dirty = true;
}
static void ivEmDia() { if (lume_iptv_versao() != ivVer) { ivVer = lume_iptv_versao(); ivRemonta(true); } }   // antes de usar ivVis
static const LumeCanal* ivCanalFoco() { return ivCanal >= 0 && ivCanal < (int)ivVis.size() ? &lume_iptv_canais()[ivVis[ivCanal]] : nullptr; }

// ---------------------------------------------------------------- tocar
static void ivPara() { if (!ivTocando.empty()) lume_iptv_parar(); ivTocando.clear(); ivTocandoCanal = -1; ivEstado = LUME_IPTV_PARADO; ivAviso[0] = 0; dirty = true; }
static void ivToca(const LumeCanal& c) {
    lume_iptv_tocar(c); ivTocando = c.url; ivTocandoCanal = ivCanal; ivEstado = LUME_IPTV_ABRINDO; ivAviso[0] = 0; ivVideoVer = 0;
    if (ivVideo.px) for (int i = 0; i < ivVideo.w * ivVideo.h; i++) ivVideo.px[i] = 0xFF000000u;
    ivVideo.id = serieNova(); dirty = true;
}
static void ivAbreCheia() {
    const LumeCanal* c = ivCanalFoco(); if (!c) return;
    ivCheia = true; ivFaixaMs = 4500; if (ivTocando != c->url || ivEstado == LUME_IPTV_ERRO) ivToca(*c);
    lume_iptv_visto(c->url); dirty = true;
}
static void ivTrocaCheia(int d) {
    if (ivVis.empty()) return; ivCanal = (ivCanal + d + (int)ivVis.size()) % (int)ivVis.size();
    const LumeCanal* c = ivCanalFoco(); ivToca(*c); lume_iptv_visto(c->url); ivFaixaMs = 4500;
}
static void iptvSaiu() { ivPara(); ivCheia = false; ivJanListas = false; ivTeclado = false; }
// Área da prévia (à direita) para o tamanho em que o tocador entrega o vídeo
struct IvCols { int gx, gw, cx, cw, px, pw, y, h, vx, vy, vw, vh; };
static IvCols ivCols() {
    IvCols k; int g = estreita() ? 20 : 24; k.y = CORPO_Y - 24; k.h = CORPO_FIM - k.y;
    k.gx = MX(); k.gw = estreita() ? 280 : 380; k.cx = k.gx + k.gw + g; k.cw = estreita() ? 470 : 640; k.px = k.cx + k.cw + g; k.pw = SW - MX() - k.px;
    k.vx = k.px + 20; k.vy = k.y + 20; k.vw = (k.pw - 40) & ~1; k.vh = (k.vw * 9 / 16) & ~1; return k;
}
static void ivVideoTam(int w, int h) {
    if (ivVideo.w == w && ivVideo.h == h && ivVideo.px) return;
    imgFree(ivVideo); ivVideo = imgNew(w, h); if (ivVideo.px) for (int i = 0; i < w * h; i++) ivVideo.px[i] = 0xFF000000u;
    ivVideo.opaca = true; ivVideoVer = 0; lume_iptv_saida(w, h);
}

// ---------------------------------------------------------------- a cada quadro (lume_tick)
static bool iptvTick(int dt) {
    if (tab != TAB_IPTV) return false;
    bool suja = false;
    if (lume_iptv_versao() != ivVer) { ivEmDia(); suja = true; }
    if (lume_iptv_logos_versao() != ivLogosVer) { ivLogosVer = lume_iptv_logos_versao(); suja = true; }
    IvCols k = ivCols(); if (ivCheia) ivVideoTam(SW, SH); else ivVideoTam(k.vw, k.vh);
    if (!ivTocando.empty()) {
        char a[200]; int e = lume_iptv_estado(a, sizeof a);
        if (e != ivEstado || strcmp(a, ivAviso)) { ivEstado = e; scpy(ivAviso, sizeof ivAviso, a); suja = true; }
        if (ivVideo.px && lume_iptv_quadro(ivVideo.px, ivVideo.w, ivVideo.h, &ivVideoVer)) { ivVideo.id = serieNova(); suja = true; }
    }
    if (ivFaixaMs > 0) { ivFaixaMs -= dt; if (ivFaixaMs <= 0) suja = true; }
    // prévia: parado 1 s num canal da lista de canais (sem janela aberta)
    const LumeCanal* c = ivCanalFoco();
    if (!ivCheia && ivZona == 1 && c && !ivJanListas && !ivTeclado && ivTocando != c->url) {
        if (!ivTocando.empty()) ivPara();
        ivParadoMs += dt; if (ivParadoMs >= 1000) { ivParadoMs = 0; ivToca(*c); suja = true; }
    } else if (!ivCheia && (ivZona != 1 || !c) && !ivTocando.empty()) ivPara();
    return suja;
}

// ---------------------------------------------------------------- desenho
static void ivNumero(SB& t, int n) {   // 12.345
    char b[16]; int k = 0, m = n < 0 ? 0 : n; do { if (k && k % 4 == 3) b[k++] = '.'; b[k++] = (char)('0' + m % 10); m /= 10; } while (m && k < 15);
    char o[16]; int j = 0; while (k) o[j++] = b[--k]; o[j] = 0; t.s(o);
}
static const Img* ivLogo(const std::string& url) {
    if (url.empty()) return nullptr;
    auto f = ivLogos.find(url); if (f != ivLogos.end()) return &f->second;
    int w, h; const uint32_t* px = lume_iptv_logo(url, &w, &h); if (!px) return nullptr;
    if (ivLogos.size() > 600) { for (auto& i : ivLogos) imgFree(i.second); ivLogos.clear(); }
    return &(ivLogos[url] = imgFromARGB(px, w, h));
}
// Logo do canal dentro de um quadrado (ou as iniciais, se não há logo)
static void ivLogoBox(const LumeCanal& c, int x, int y, int s, int r) {
    fillRound(x, y, s, s, r, T->claro ? T->dica : T->carvao);
    if (const Img* im = ivLogo(c.logo)) {
        int lw = im->w, lh = im->h; float k = (float)(s - 12) / imax(lw, lh); int dw = imax(1, (int)(lw * k)), dh = imax(1, (int)(lh * k));
        drawImgEsc(*im, x + (s - dw) / 2, y + (s - dh) / 2, dw, dh, 0);
        return;
    }
    char ini[8] = ""; int k = 0; for (const char* p = c.nome.c_str(); *p && k < 2; p++) if ((*p >= 'A' && *p <= 'Z') || (*p >= 'a' && *p <= 'z') || (*p >= '0' && *p <= '9')) ini[k++] = (char)(*p >= 'a' && *p <= 'z' ? *p - 32 : *p);
    ini[k] = 0; drawTextC(s >= 80 ? LF_M36 : LF_M28, x + s / 2, textYCenter(s >= 80 ? LF_M36 : LF_M28, y, s), ini, T->apoio);
}
static void ivAoVivo(int x, int y) {   // selo "AO VIVO"
    int w = textW(LF_S20, "AO VIVO") + 44; fillRound(x, y, w, 34, 17, Col{220, 38, 38, 255}); fillRound(x + 14, y + 12, 10, 10, 5, C_BRANCO);
    drawText(LF_S20, x + 32, textYCenter(LF_S20, y, 34), "AO VIVO", C_BRANCO);
}
static void ivVazio(const IvCols& k) {
    int w = imin(1100, LARG()), x = (SW - w) / 2, y = 290, h = 520;
    fillRound(x, y, w, h, 32, T->chapa); drawIcone(IC_TELA, SW / 2, y + 110, 88, T->luz, 22);
    drawTextFitC(LF_L40, SW / 2, y + 180, lume_iptv_baixando() ? "Lendo as listas de canais…" : "Nenhuma lista de canais ainda", T->texto, w - 96);
    wrapText(LF_R24, SW / 2, y + 252, "Aperte OPTIONS e adicione o endereço da sua lista (M3U ou M3U8, começa com http:// ou https://). "
             "Também vale um arquivo .m3u num pendrive ou na pasta /data/lume-tv/iptv do Bartop.", T->apoio, w - 140, 36, 4, true, 1);
    acaoJanela(SW / 2 - 200, y + h - 108, 400, 72, "Adicionar lista", true); (void)k;
}
static void desenhaIPTV() {
    ivEmDia();
    const std::vector<LumeCanal>& C = lume_iptv_canais(); IvCols k = ivCols(); SB t;
    drawText(LF_L64, MX(), textYCenter(LF_L64, 120, 56), "TV ao vivo", T->texto);
    t.clear(); if (lume_iptv_baixando()) t.s("Atualizando as listas…  •  "); ivNumero(t, (int)C.size()); t.s(C.size() == 1 ? " canal" : " canais").s("  •  "); t.i((int)lume_iptv_listas().size()).s(lume_iptv_listas().size() == 1 ? " lista" : " listas");
    drawTextFitR(LF_R24, SW - MX(), textYCenter(LF_R24, 120, 56), t.b, lume_iptv_baixando() ? T->luz : T->apoio, LARG() / 2);
    if (C.empty()) { ivVazio(k); return; }
    // grupos
    fillRound(k.gx, k.y, k.gw, k.h, 28, T->chapa);
    const int gh = 64, gg = 6, gcabe = (k.h - 24 + gg) / (gh + gg); int ng = (int)ivGrupos.size();
    if (ivGrupo < ivTopoG) ivTopoG = ivGrupo; if (ivGrupo >= ivTopoG + gcabe) ivTopoG = ivGrupo - gcabe + 1; ivTopoG = iclamp(ivTopoG, 0, imax(0, ng - gcabe));
    for (int i = ivTopoG; i < ng && i < ivTopoG + gcabe; i++) {
        const IvGrupo& g = ivGrupos[i]; int y = k.y + 12 + (i - ivTopoG) * (gh + gg), x = k.gx + 12, w = k.gw - 24; bool esc = i == ivGrupo, foco = esc && ivZona == 0;
        if (esc) { fillRound(x, y, w, gh, 18, foco ? (T->claro ? T->dica : T->chapa2) : withA(T->chapa2, 170)); fillRound(x + 2, y + 16, 5, gh - 32, 3, T->brasa); }
        int ix = x + 24; int ic = g.tipo == IVG_FAV ? IC_ESTRELA : g.tipo == IVG_VISTOS ? IC_REINICIAR : g.tipo == IVG_TODOS ? IC_LINHAS : g.tipo == IVG_BUSCA ? IC_BUSCA : -1;
        if (ic >= 0) { drawIcone(ic, ix + 12, y + gh / 2, 24, esc ? T->luz : T->apoio, 24); ix += 40; }
        t.clear(); ivNumero(t, g.n); int nw = textW(LF_R24, t.b);
        drawTextFitR(LF_R24, x + w - 18, textYCenter(LF_R24, y, gh), t.b, T->apoio, nw + 4);
        drawTextFit(LF_M24, ix, textYCenter(LF_M24, y, gh), g.nome.c_str(), esc ? T->texto : withA(T->texto, 215), x + w - 18 - nw - 18 - ix); marcaLinha(x, y, w, gh, g.nome.c_str());
        if (foco) strokeRound(x - 3, y - 3, w + 6, gh + 6, 21, 3, T->luz);
    }
    rolagem(k.gx + k.gw - 9, k.y + 16, k.h - 32, (float)ivTopoG, gcabe, ng);
    // canais
    fillRound(k.cx, k.y, k.cw, k.h, 28, T->chapa);
    const int ch = 92, cg = 8, ccabe = (k.h - 24 + cg) / (ch + cg); int nc = (int)ivVis.size();
    if (ivCanal < ivTopoC) ivTopoC = ivCanal; if (ivCanal >= ivTopoC + ccabe) ivTopoC = ivCanal - ccabe + 1; ivTopoC = iclamp(ivTopoC, 0, imax(0, nc - ccabe));
    if (!nc) {
        const IvGrupo& g = ivGrupos[iclamp(ivGrupo, 0, ng - 1)];
        wrapText(LF_R24, k.cx + k.cw / 2, k.y + k.h / 2 - 40, g.tipo == IVG_FAV ? "Nenhum favorito ainda. Aperte Triângulo num canal para guardar aqui." : g.tipo == IVG_VISTOS ? "Os canais que você abrir em tela cheia aparecem aqui." : "Nenhum canal com esse nome.", T->apoio, k.cw - 80, 36, 3, true, 1);
    }
    bool mostraGrupo = ivGrupos[iclamp(ivGrupo, 0, ng - 1)].tipo != IVG_LISTA;
    for (int i = ivTopoC; i < nc && i < ivTopoC + ccabe; i++) {
        const LumeCanal& c = C[ivVis[i]]; int y = k.y + 12 + (i - ivTopoC) * (ch + cg), x = k.cx + 12, w = k.cw - 24; bool foco = i == ivCanal, ativo = foco && ivZona == 1;
        if (foco) fillRound(x, y, w, ch, 20, ativo ? (T->claro ? T->dica : T->chapa2) : withA(T->chapa2, 140));
        ivLogoBox(c, x + 12, y + 10, ch - 20, 14);
        int tx = x + 12 + ch - 20 + 20, fav = lume_iptv_favorito(c.url), dir = x + w - 20 - (fav ? 40 : 0);
        if (fav) drawIcone(IC_ESTRELA, x + w - 34, y + ch / 2, 26, T->luz, 26);
        if (ivTocando == c.url && !ivCheia && ivEstado == LUME_IPTV_TOCANDO) { fillRound(dir - 14, y + ch / 2 - 7, 14, 14, 7, Col{220, 38, 38, 255}); dir -= 28; }
        drawTextFit(LF_M28, tx, y + 14, c.nome.c_str(), T->texto, dir - tx);
        t.clear(); if (mostraGrupo) t.s(c.grupo.c_str()); else { t.s("Canal "); t.i(i + 1); }
        drawTextFit(LF_R24, tx, y + 52, t.b, T->apoio, dir - tx); marcaLinha(x, y, w, ch, c.nome.c_str());
        if (ativo) strokeRound(x - 3, y - 3, w + 6, ch + 6, 23, 3, T->luz);
    }
    rolagem(k.cx + k.cw - 9, k.y + 16, k.h - 32, (float)ivTopoC, ccabe, nc);
    // prévia
    fillRound(k.px, k.y, k.pw, k.h, 28, T->chapa);
    const LumeCanal* c = ivCanalFoco();
    fillRound(k.vx, k.vy, k.vw, k.vh, 18, C_PRETO);
    bool tocando = c && ivTocando == c->url;
    if (tocando && ivEstado == LUME_IPTV_TOCANDO && ivVideo.px && ivVideo.w == k.vw) drawImg(ivVideo, k.vx, k.vy, 18);
    else if (c) {
        int s = imin(k.vh - 90, 150); ivLogoBox(*c, k.vx + (k.vw - s) / 2, k.vy + (k.vh - s) / 2 - 24, s, 24);
        const char* m = !tocando ? "A prévia começa em instantes" : ivEstado == LUME_IPTV_ERRO ? ivAviso : "Abrindo o canal…";
        drawTextFitC(LF_R24, k.vx + k.vw / 2, k.vy + k.vh - 54, m, tocando && ivEstado == LUME_IPTV_ERRO ? Col{255, 140, 130, 255} : Col{200, 190, 180, 255}, k.vw - 40);
    }
    if (!c) return;
    int y = k.vy + k.vh + 26, x = k.px + 24, w = k.pw - 48;
    if (tocando && ivEstado == LUME_IPTV_TOCANDO) { ivAoVivo(x, y); y += 50; }
    y += wrapText(LF_L40, x, y, c->nome.c_str(), T->texto, w, 52, 2, true) * 52 + 8;
    drawTextFit(LF_R24, x, y, c->grupo.c_str(), T->apoio, w); y += 44;
    if (tocando && ivEstado == LUME_IPTV_ERRO) y += wrapText(LF_R24, x, y, ivAviso, T->erro, w, 34, 3, true) * 34 + 10;
    if (y < k.y + k.h - 90) wrapText(LF_R24, x, k.y + k.h - 84, "X assiste em tela cheia. Lá, cima e baixo trocam de canal.", withA(T->apoio, 200), w, 32, 2, true);
}
// Tela cheia: só o vídeo; a faixa com logo e nome aparece ao trocar de canal (e com qualquer botão)
static void desenhaIPTVCheia() {
    ivEmDia();
    fillRect(0, 0, SW, SH, C_PRETO); const LumeCanal* c = ivCanalFoco();
    if (ivEstado == LUME_IPTV_TOCANDO && ivVideo.px && ivVideo.w == SW) drawImg(ivVideo, 0, 0, 0);
    else if (c) {
        ivLogoBox(*c, SW / 2 - 90, SH / 2 - 150, 180, 32);
        drawTextFitC(LF_L40, SW / 2, SH / 2 + 60, c->nome.c_str(), C_BRANCO, SW - 200);
        if (ivEstado == LUME_IPTV_ERRO) { wrapText(LF_R28, SW / 2, SH / 2 + 130, ivAviso, Col{255, 150, 140, 255}, imin(1100, SW - 200), 40, 3, true, 1); drawTextFitC(LF_R24, SW / 2, SH / 2 + 260, "X tenta de novo  •  Cima e baixo trocam de canal  •  Bola volta", Col{200, 190, 180, 255}, SW - 200); }
        else drawTextFitC(LF_R28, SW / 2, SH / 2 + 130, "Abrindo o canal…", Col{200, 190, 180, 255}, SW - 200);
    }
    if (!c || (ivFaixaMs <= 0 && ivEstado == LUME_IPTV_TOCANDO)) return;
    int h = 190, y = SH - h - 40, x = MX(), w = LARG(); SB t;
    fillRound(x, y, w, h, 32, withA(Col{12, 10, 9, 255}, 225)); strokeRound(x, y, w, h, 32, 2, withA(T->luz, 120));
    ivLogoBox(*c, x + 28, y + 28, h - 56, 24);
    int tx = x + 28 + h - 56 + 32, dir = x + w - 36;
    t.clear(); t.i(ivCanal + 1).s(" de "); ivNumero(t, (int)ivVis.size()); drawTextR(LF_R24, dir, y + 32, t.b, Col{200, 190, 180, 255});
    if (ivEstado == LUME_IPTV_TOCANDO) ivAoVivo(tx, y + 28);
    drawTextFit(LF_L58, tx, y + 64, c->nome.c_str(), C_BRANCO, dir - tx - 200);
    t.clear(); t.s(c->grupo.c_str()); if (lume_iptv_favorito(c->url)) t.s("  •  Favorito");
    int dicasW = imin(560, (dir - tx) / 2);   // em 4:3 o grupo e as dicas dividem a linha sem encostar
    drawTextFit(LF_R24, tx, y + 140, t.b, Col{200, 190, 180, 255}, dir - tx - dicasW - 40);
    drawTextFitR(LF_R24, dir, y + 140, "Cima e baixo trocam  •  Triângulo favorita  •  Bola volta", Col{200, 190, 180, 255}, dicasW);
}
static const char* ivEspecial(int k) { return k == 0 ? (ivTPag == 1 ? "abc" : "ABC") : k == 1 ? (ivTPag == 2 ? "abc" : "#+=") : k == 2 ? (ivTecEndereco ? "http://" : "Espaço") : k == 3 ? "Apagar" : ivTecEndereco ? "Adicionar" : "Pronto"; }
static void iptvJanela() {
    if (ivTeclado) {
        Tecla5 U[5]; for (int k = 0; k < 5; k++) U[k] = Tecla5{ivEspecial(k), k * 2, k * 2 + 2, -1, k == 4};
        Jan j = janela(tecladoLarg() + 112, 44 + 62 + 100 + 5 * 68 + 76, ivTecEndereco ? "Endereço da lista de canais" : "Buscar canal", 0, jv());
        campo(j.cx, j.cy, j.cw, 72, ivTexto, ivTecEndereco ? "http://servidor/lista.m3u" : "Nome do canal", true);
        tecladoDesenha(j.cx, j.cy + 100, WIFI_TECLAS[ivTPag], U, 5, ivTRow, ivTRow == 4 ? ivTCol / 2 * 2 : ivTCol);
        dicasLimpa(); dica(B_X, "Digitar"); dica(B_QUAD, "Apagar"); dica(B_TRI, "Maiúsculas"); dica(B_OPT, ivTecEndereco ? "Adicionar" : "Pronto"); dica(B_BOLA, "Voltar"); janelaDicas(j); janelaFim(); return;
    }
    const std::vector<LumeIptvLista>& L = lume_iptv_listas(); int n = (int)L.size() + 2; ivListaSel = iclamp(ivListaSel, 0, n - 1);
    // sem conta: a dica de vincular no lugar da explicação (as listas postas pelo PC só aparecem com a conta)
    Jan j = janela(1180, 820, "Listas de canais", lume_iptv_vinculado() ? "Os canais de todas as listas aparecem juntos. Cada lista é atualizada sozinha uma vez por dia e quando você abre a aba."
                                                                      : "Vincule este Bartop à sua conta Lume para ver as listas que você colocou pelo PC.", jv());
    const int lh = 76, cabe = imax(1, (j.y + j.h - 110 - j.cy) / (lh + 10)); int ini = ivListaSel >= cabe ? ivListaSel - cabe + 1 : 0; SB t;
    for (int i = ini; i < n && i < ini + cabe; i++) {
        int y = j.cy + (i - ini) * (lh + 10); bool f = i == ivListaSel;
        if (i < (int)L.size()) {
            const LumeIptvLista& l = L[i]; t.clear();
            if (ivConfirma == i) t.s("Triângulo de novo tira a lista"); else if (l.baixando) t.s("Atualizando…"); else if (l.erro) t.s(l.aviso.c_str()); else { if (!l.contaId.empty()) t.s("Na conta  •  "); ivNumero(t, l.canais); t.s(l.canais == 1 ? " canal" : " canais"); }
            SB nome; nome.clear(); nome.s(l.arquivo ? "Arquivo: " : "").s(l.nome.c_str());
            linhaLista(j.cx, y, j.cw, lh, nome.b, t.b, f, 0, ivConfirma == i || l.erro ? T->erro : Col{0, 0, 0, 0}, false, T->carvao);
        } else acaoJanela(j.cx, y, j.cw, lh, i == (int)L.size() ? "Adicionar lista" : lume_iptv_baixando() ? "Atualizando…" : "Atualizar todas agora", f);
    }
    rolagem(j.cx + j.cw + 18, j.cy, cabe * (lh + 10) - 10, (float)ini, cabe, n);
    dicasLimpa(); dica(B_X, ivListaSel == (int)L.size() ? "Adicionar" : ivListaSel > (int)L.size() ? "Atualizar" : "");
    if (ivListaSel < (int)L.size() && !L[ivListaSel].arquivo && L[ivListaSel].contaId.empty()) dica(B_TRI, "Tirar a lista"); dica(B_BOLA, "Fechar"); janelaDicas(j); janelaFim();
}
static void iptvDicas() {
    ivEmDia();
    if (lume_iptv_canais().empty()) { dica(B_OPT, "Listas"); return; }
    if (ivZona == 0) { dica(B_X, "Ver canais"); dica(B_QUAD, "Buscar"); dica(B_OPT, "Listas"); return; }
    if (const LumeCanal* c = ivCanalFoco()) { dica(B_X, "Tela cheia"); dica(B_TRI, lume_iptv_favorito(c->url) ? "Tirar dos favoritos" : "Favoritar"); }
    dica(B_QUAD, "Buscar"); dica(B_OPT, "Listas"); dica(B_BOLA, "Grupos");
}

// ---------------------------------------------------------------- botões
static void ivTecla(char c) { int n = slen(ivTexto); if (n < (int)sizeof ivTexto - 1) { ivTexto[n] = c; ivTexto[n + 1] = 0; } }
static void ivBuscaViva() { if (ivTecEndereco) return; scpy(ivBusca, sizeof ivBusca, ivTexto); ivGrupo = 0; ivRemonta(false); ivZona = 1; }
static void ivAbreTeclado(bool endereco) { ivTeclado = true; ivTecEndereco = endereco; ivTRow = 1; ivTCol = 0; ivTPag = 0; scpy(ivTexto, sizeof ivTexto, endereco ? "http://" : ivBusca); }
static void ivTecladoFim(bool ok) {
    if (ivTecEndereco) {
        if (!ok) { ivTeclado = false; return; }
        if (lume_iptv_adicionar(ivTexto)) { ivTeclado = false; ivJanListas = false; toast("Lista adicionada. Os canais aparecem quando ela terminar de baixar."); }
        else toast(lume_iptv_motivo());
        return;
    }
    ivTeclado = false; if (!ok) { ivTexto[0] = 0; ivBusca[0] = 0; ivRemonta(true); }
}
static void ivTecladoPress(int b) {
    if (b == LB_CIRCLE) ivTecladoFim(false);
    else if (b == LB_OPTIONS) ivTecladoFim(true);
    else if (b == LB_SQUARE) { int n = slen(ivTexto); if (n) { ivTexto[n - 1] = 0; ivBuscaViva(); } }
    else if (b == LB_L1 || b == LB_TRIANGLE) ivTPag = ivTPag == 1 ? 0 : 1;
    else if (b == LB_R1) ivTPag = ivTPag == 2 ? 0 : 2;
    else if (b == LB_UP) { if (ivTRow > 0) ivTRow--; }
    else if (b == LB_DOWN) { if (ivTRow < 4) ivTRow++; }
    else if (b == LB_LEFT) ivTCol = ivTRow == 4 ? (ivTCol / 2 + 4) % 5 * 2 : (ivTCol + 9) % 10;
    else if (b == LB_RIGHT) ivTCol = ivTRow == 4 ? (ivTCol / 2 + 1) % 5 * 2 : (ivTCol + 1) % 10;
    else if (b == LB_CROSS) {
        if (ivTRow < 4) { ivTecla(WIFI_TECLAS[ivTPag][ivTRow][ivTCol]); ivBuscaViva(); return; }
        switch (ivTCol / 2) {
            case 0: ivTPag = ivTPag == 1 ? 0 : 1; break;
            case 1: ivTPag = ivTPag == 2 ? 0 : 2; break;
            case 2: if (ivTecEndereco) { for (const char* p = "http://"; *p; p++) ivTecla(*p); } else { ivTecla(' '); ivBuscaViva(); } break;
            case 3: { int n = slen(ivTexto); if (n) { ivTexto[n - 1] = 0; ivBuscaViva(); } } break;
            default: ivTecladoFim(true);
        }
    }
}
static void ivListasPress(int b) {
    const std::vector<LumeIptvLista>& L = lume_iptv_listas(); int n = (int)L.size() + 2;
    if (b != LB_TRIANGLE) ivConfirma = -1;
    if (b == LB_CIRCLE) ivJanListas = false;
    else if (b == LB_UP) { if (ivListaSel > 0) ivListaSel--; }
    else if (b == LB_DOWN) { if (ivListaSel < n - 1) ivListaSel++; }
    else if (b == LB_CROSS && ivListaSel == (int)L.size()) ivAbreTeclado(true);
    else if (b == LB_CROSS && ivListaSel > (int)L.size()) { if (!lume_iptv_baixando()) { lume_iptv_atualizar(); toast("Atualizando as listas de canais"); } }
    else if (b == LB_TRIANGLE && ivListaSel < (int)L.size()) {
        if (L[ivListaSel].arquivo) { toast("Para tirar um arquivo, apague-o da pasta ou do pendrive"); return; }
        if (!L[ivListaSel].contaId.empty()) { toast("Esta lista está na sua conta Lume. Tire pelo Lume do PC."); return; }
        if (ivConfirma != ivListaSel) { ivConfirma = ivListaSel; return; }
        ivConfirma = -1; toast(lume_iptv_remover(ivListaSel) ? "Lista tirada do Bartop" : lume_iptv_motivo());
    }
}
static bool iptvPegaTudo() { return tab == TAB_IPTV && (ivCheia || ivTeclado || ivJanListas); }   // L1/R1 não trocam de aba
static void iptvPress(int b) {
    ivEmDia();
    if (ivTeclado) { ivTecladoPress(b); return; }
    if (ivJanListas) { ivListasPress(b); return; }
    if (ivCheia) {
        if (b == LB_CIRCLE) { ivCheia = false; ivFaixaMs = 0; IvCols k = ivCols(); ivVideoTam(k.vw, k.vh); }
        else if (b == LB_UP) ivTrocaCheia(-1);
        else if (b == LB_DOWN) ivTrocaCheia(1);
        else if (b == LB_CROSS && ivEstado == LUME_IPTV_ERRO) { if (const LumeCanal* c = ivCanalFoco()) ivToca(*c); ivFaixaMs = 4500; }
        else if (b == LB_TRIANGLE) { if (const LumeCanal* c = ivCanalFoco()) { lume_iptv_favorito_troca(c->url); toast(lume_iptv_favorito(c->url) ? "Guardado nos favoritos" : "Tirado dos favoritos"); } ivFaixaMs = 4500; }
        else ivFaixaMs = ivFaixaMs > 0 && b == LB_CROSS ? 0 : 4500;
        dirty = true; return;
    }
    if (b == LB_OPTIONS) { ivJanListas = true; ivListaSel = lume_iptv_listas().empty() ? 0 : ivListaSel; ivConfirma = -1; return; }
    if (lume_iptv_canais().empty()) { if (b == LB_CROSS) { ivJanListas = true; ivListaSel = (int)lume_iptv_listas().size(); } return; }
    if (b == LB_SQUARE) { ivAbreTeclado(false); return; }
    int ng = (int)ivGrupos.size(), nc = (int)ivVis.size();
    if (ivZona == 0) {
        int g = ivGrupo;
        if (b == LB_UP && ivGrupo > 0) ivGrupo--; else if (b == LB_DOWN && ivGrupo < ng - 1) ivGrupo++;
        else if (b == LB_L2) ivGrupo = imax(0, ivGrupo - 8); else if (b == LB_R2) ivGrupo = imin(ng - 1, ivGrupo + 8);
        else if ((b == LB_RIGHT || b == LB_CROSS) && nc) { ivZona = 1; ivParadoMs = 0; }
        if (g != ivGrupo) { ivMontaCanais(); ivCanal = 0; ivTopoC = 0; }
        return;
    }
    int c = ivCanal;
    if (b == LB_UP && ivCanal > 0) ivCanal--; else if (b == LB_DOWN && ivCanal < nc - 1) ivCanal++;
    else if (b == LB_L2) ivCanal = imax(0, ivCanal - 8); else if (b == LB_R2) ivCanal = imin(nc - 1, ivCanal + 8);
    else if (b == LB_LEFT || b == LB_CIRCLE) ivZona = 0;
    else if (b == LB_CROSS) ivAbreCheia();
    else if (b == LB_TRIANGLE) { if (const LumeCanal* k = ivCanalFoco()) { lume_iptv_favorito_troca(k->url); toast(lume_iptv_favorito(k->url) ? "Guardado nos favoritos" : "Tirado dos favoritos"); } }
    if (c != ivCanal) ivParadoMs = 0;
}
#endif
