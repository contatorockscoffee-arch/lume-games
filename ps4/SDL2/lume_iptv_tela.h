// Bartop: aba TV (listas M3U/IPTV). Lista com filmes ou séries abre num início com quatro cartões: TV ao vivo, Filmes,
// Séries e Listas. TV ao vivo: três colunas: grupos (com Todos, Favoritos e Vistos por último), canais com a logo e, à
// direita, a prévia do canal em foco, que começa a tocar depois de 1 s parado nele. Filmes: pastas, capas e detalhes;
// X assiste em tela cheia. Séries: pastas e séries; X abre a série com as temporadas à esquerda e os episódios no meio;
// no fim de um episódio o próximo começa sozinho.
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
// Seções: a lista que tem filmes ou séries abre num início com quatro cartões (TV ao vivo, Filmes, Séries, Listas).
// Lista só de canais vai direto para a TV ao vivo. O tipo de cada item vem do leitor (lume_m3u_tipo).
enum { IVS_INICIO, IVS_VIVO, IVS_FILMES, IVS_SERIES };
struct IvGrupo { std::string nome; int n, tipo, temporada = 0; };   // tipo: 0 pasta da lista, 1 todos, 2 favoritos, 3 vistos, 4 busca, 5 temporada
enum { IVG_LISTA, IVG_TODOS, IVG_FAV, IVG_VISTOS, IVG_BUSCA, IVG_TEMPORADA };
// Série: episódios da mesma pasta com o mesmo nome de série, em ordem de temporada e episódio. capa: o primeiro com logo.
struct IvSerie { std::string nome, grupo; int capa, temporadas; std::vector<int> eps; };
static std::vector<IvSerie> ivSeries; static std::vector<int> ivSerieDe;   // ivSerieDe: item -> série (-1 quem não é episódio)
static int ivNTipo[3] = {0, 0, 0}, ivSecao = IVS_INICIO, ivInicioSel = 0, ivSerie = -1, ivVoltaGrupo = 0, ivVoltaCanal = 0;
static const LumeCanal* ivSecoesDe = nullptr; static size_t ivSecoesN = 0;
static std::vector<IvGrupo> ivGrupos; static std::vector<int> ivVis;   // ivVis: itens do grupo escolhido (índices em lume_iptv_canais; na lista de séries, em ivSeries)
static std::unordered_map<std::string, int> ivPorUrl;                   // endereço -> primeiro canal com ele (favoritos e vistos)
static int ivZona = 1, ivGrupo = 0, ivCanal = 0, ivTopoG = 0, ivTopoC = 0; static uint32_t ivVer = 0, ivLogosVer = 0;
static char ivBusca[100] = ""; static bool ivCheia = false, ivJanListas = false, ivTeclado = false, ivTecEndereco = false;
static int ivFaixaMs = 0, ivParadoMs = 0, ivEstado = LUME_IPTV_PARADO, ivListaSel = 0, ivConfirma = -1, ivTRow = 1, ivTCol = 0, ivTPag = 0;
static char ivTexto[600] = "", ivAviso[200] = ""; static std::string ivTocando; static int ivTocandoCanal = -1;
static Img ivVideo = {0, 0, 0, 0, false}; static uint32_t ivVideoVer = 0;
static std::unordered_map<std::string, Img> ivLogos;

int lume_iptv_aba(void) { return tab == TAB_IPTV; }
// A aba TV é uma aba como as outras: L1/R1 passam por ela, com a barra de abas à vista e um botão Entrar na TV.
// X entra no modo TV, de tela inteira (como o modo emulador): sem a barra de abas do Lume; no topo, as seções e a busca.
// Lá dentro L1/R1 passam pelas seções e, depois da última (ou antes da primeira), seguem para as abas do Lume.
// Bola na raiz (no início, ou nos grupos de uma lista só de canais) sai do modo TV e volta para a aba TV.
static void setTab(int t); static int ivTabAntes = -1; static bool ivDentro = false;   // ivDentro: no modo TV
static void iptvEntrou(int antes) { if (antes != TAB_IPTV) ivTabAntes = antes; ivDentro = false; }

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
static bool ivTemInicio() { return ivNTipo[LUME_M3U_FILME] + ivNTipo[LUME_M3U_EPISODIO] > 0; }
static bool ivNasSeries() { return ivSecao == IVS_SERIES && ivSerie < 0; }   // ivVis aponta para ivSeries
// Conta os tipos e junta os episódios em séries. Só refaz quando os itens mudam (favorito e visto não mexem aqui).
static void ivMontaSecoes() {
    const std::vector<LumeCanal>& C = lume_iptv_canais();
    if (C.data() != ivSecoesDe || C.size() != ivSecoesN) {
        ivSecoesDe = C.data(); ivSecoesN = C.size(); ivSeries.clear(); ivSerieDe.assign(C.size(), -1); ivSerie = -1;
        ivNTipo[0] = ivNTipo[1] = ivNTipo[2] = 0; std::unordered_map<std::string, int> idx; std::string k;
        for (int i = 0; i < (int)C.size(); i++) {
            const LumeCanal& c = C[i]; ivNTipo[iclamp(c.tipo, 0, 2)]++; if (c.tipo != LUME_M3U_EPISODIO) continue;
            k = c.grupo; k += '\x1f'; for (char ch : c.serie) k += (char)(ch >= 'A' && ch <= 'Z' ? ch + 32 : ch);
            auto r = idx.emplace(k, (int)ivSeries.size()); if (r.second) ivSeries.push_back({c.serie, c.grupo, i, 0, {}});
            IvSerie& s = ivSeries[r.first->second]; s.eps.push_back(i); ivSerieDe[i] = r.first->second;
            if (C[s.capa].logo.empty() && !c.logo.empty()) s.capa = i;
        }
        for (IvSerie& s : ivSeries) {
            std::stable_sort(s.eps.begin(), s.eps.end(), [&C](int a, int b) { return C[a].temporada != C[b].temporada ? C[a].temporada < C[b].temporada : C[a].episodio < C[b].episodio; });
            s.temporadas = 0; int ult = -1; for (int e : s.eps) if (C[e].temporada != ult) { ult = C[e].temporada; s.temporadas++; }
        }
    }
    if ((ivSecao == IVS_FILMES && !ivNTipo[LUME_M3U_FILME]) || (ivSecao == IVS_SERIES && !ivNTipo[LUME_M3U_EPISODIO]) || (ivSecao == IVS_VIVO && !ivNTipo[0] && ivTemInicio())) ivSecao = IVS_INICIO;
    if (ivSecao == IVS_INICIO && !ivTemInicio()) ivSecao = IVS_VIVO;   // lista só de canais: direto na TV ao vivo
}
static int ivTipoSecao() { return ivSecao == IVS_FILMES ? LUME_M3U_FILME : ivSecao == IVS_SERIES ? LUME_M3U_EPISODIO : LUME_M3U_AO_VIVO; }
static bool ivSerieFav(const IvSerie& s) { return lume_iptv_favorito(lume_iptv_canais()[s.capa].url); }   // a série favorita é a capa dela
static const char* ivTodosNome() { return ivSecao == IVS_FILMES ? "Todos os filmes" : ivSecao == IVS_SERIES ? "Todas as séries" : "Todos os canais"; }
static void ivMontaGrupos() {
    const std::vector<LumeCanal>& C = lume_iptv_canais(); std::string antes = ivGrupo < (int)ivGrupos.size() ? ivGrupos[ivGrupo].nome : "";
    int tipoAntes = ivGrupo < (int)ivGrupos.size() ? ivGrupos[ivGrupo].tipo : IVG_TODOS;
    ivMontaSecoes(); ivGrupos.clear(); ivPorUrl.clear(); std::unordered_map<std::string, int> idx;
    for (int i = 0; i < (int)C.size(); i++) ivPorUrl.emplace(C[i].url, i);
    if (ivSecao == IVS_INICIO) { ivGrupo = 0; return; }
    if (ivSerie >= 0 && ivSerie < (int)ivSeries.size()) {   // série aberta: as temporadas à esquerda
        for (int e : ivSeries[ivSerie].eps) {
            if (ivGrupos.empty() || ivGrupos.back().temporada != C[e].temporada) { SB t; t.clear(); t.s("Temporada ").i(C[e].temporada); ivGrupos.push_back({t.b, 0, IVG_TEMPORADA, C[e].temporada}); }
            ivGrupos.back().n++;
        }
        ivGrupo = 0; for (int i = 0; i < (int)ivGrupos.size(); i++) if (tipoAntes == IVG_TEMPORADA && ivGrupos[i].nome == antes) ivGrupo = i;
        return;
    }
    int nFav = 0, nVis = 0, nBusca = 0, nTodos = 0, quer = ivTipoSecao();
    if (ivNasSeries()) {
        nTodos = (int)ivSeries.size();
        for (const IvSerie& s : ivSeries) { nFav += ivSerieFav(s); if (ivBusca[0] && ivContem(s.nome, ivBusca)) nBusca++; }
        std::vector<char> viu(ivSeries.size(), 0);
        for (const std::string& u : lume_iptv_vistos()) { auto f = ivPorUrl.find(u); int s = f == ivPorUrl.end() ? -1 : ivSerieDe[f->second]; if (s >= 0 && !viu[s]) { viu[s] = 1; nVis++; } }
        for (const IvSerie& s : ivSeries) { auto r = idx.emplace(s.grupo, (int)ivGrupos.size()); if (r.second) ivGrupos.push_back({s.grupo, 0, IVG_LISTA}); ivGrupos[r.first->second].n++; }
    } else {
        for (auto& f : ivPorUrl) if (C[f.second].tipo == quer && lume_iptv_favorito(f.first)) nFav++;
        for (int i = 0; i < (int)C.size(); i++) {
            if (C[i].tipo != quer) continue; nTodos++;
            if (ivBusca[0] && ivContem(C[i].nome, ivBusca)) nBusca++;
            auto r = idx.emplace(C[i].grupo, (int)ivGrupos.size()); if (r.second) ivGrupos.push_back({C[i].grupo, 0, IVG_LISTA}); ivGrupos[r.first->second].n++;
        }
        for (const std::string& u : lume_iptv_vistos()) { auto f = ivPorUrl.find(u); nVis += f != ivPorUrl.end() && C[f->second].tipo == quer ? 1 : 0; }
    }
    std::vector<IvGrupo> pastas; pastas.swap(ivGrupos);
    if (ivBusca[0]) { SB t; t.clear(); t.s("Busca: ").s(ivBusca); ivGrupos.push_back({t.b, nBusca, IVG_BUSCA}); }
    ivGrupos.push_back({ivTodosNome(), nTodos, IVG_TODOS}); ivGrupos.push_back({"Favoritos", nFav, IVG_FAV}); ivGrupos.push_back({"Vistos por último", nVis, IVG_VISTOS});
    ivGrupos.insert(ivGrupos.end(), pastas.begin(), pastas.end());
    ivGrupo = 0;
    for (int i = 0; i < (int)ivGrupos.size(); i++) if (ivGrupos[i].tipo == tipoAntes && (tipoAntes != IVG_LISTA || ivGrupos[i].nome == antes)) { ivGrupo = i; break; }
    if (ivBusca[0]) ivGrupo = 0;
}
static void ivMontaCanais() {
    const std::vector<LumeCanal>& C = lume_iptv_canais(); ivVis.clear(); if (ivGrupos.empty()) return;
    const IvGrupo& g = ivGrupos[iclamp(ivGrupo, 0, (int)ivGrupos.size() - 1)];
    if (g.tipo == IVG_TEMPORADA) { if (ivSerie >= 0 && ivSerie < (int)ivSeries.size()) for (int e : ivSeries[ivSerie].eps) if (C[e].temporada == g.temporada) ivVis.push_back(e); return; }
    if (ivNasSeries()) {
        if (g.tipo == IVG_VISTOS) {
            std::vector<char> viu(ivSeries.size(), 0);
            for (const std::string& u : lume_iptv_vistos()) { auto f = ivPorUrl.find(u); int s = f == ivPorUrl.end() ? -1 : ivSerieDe[f->second]; if (s >= 0 && !viu[s]) { viu[s] = 1; ivVis.push_back(s); } }
            return;
        }
        for (int s = 0; s < (int)ivSeries.size(); s++)
            if (g.tipo == IVG_TODOS || (g.tipo == IVG_FAV && ivSerieFav(ivSeries[s])) || (g.tipo == IVG_BUSCA && ivContem(ivSeries[s].nome, ivBusca)) || (g.tipo == IVG_LISTA && ivSeries[s].grupo == g.nome)) ivVis.push_back(s);
        return;
    }
    int quer = ivTipoSecao();
    if (g.tipo == IVG_VISTOS) { for (const std::string& u : lume_iptv_vistos()) { auto f = ivPorUrl.find(u); if (f != ivPorUrl.end() && C[f->second].tipo == quer) ivVis.push_back(f->second); } return; }
    if (g.tipo == IVG_FAV) { for (auto& f : ivPorUrl) if (C[f.second].tipo == quer && lume_iptv_favorito(f.first)) ivVis.push_back(f.second); std::sort(ivVis.begin(), ivVis.end()); return; }
    for (int i = 0; i < (int)C.size(); i++)
        if (C[i].tipo == quer && (g.tipo == IVG_TODOS || (g.tipo == IVG_BUSCA && ivContem(C[i].nome, ivBusca)) || (g.tipo == IVG_LISTA && C[i].grupo == g.nome))) ivVis.push_back(i);
}
// Item de ivVis[i] (na lista de séries, a capa da série); nulo fora do lugar (ivVis pode ser da lista anterior)
static const LumeCanal* ivItem(int i) {
    const std::vector<LumeCanal>& C = lume_iptv_canais(); if (i < 0 || i >= (int)ivVis.size()) return nullptr; int k = ivVis[i];
    if (ivNasSeries()) { if (k < 0 || k >= (int)ivSeries.size()) return nullptr; k = ivSeries[k].capa; }
    return k >= 0 && k < (int)C.size() ? &C[k] : nullptr;
}
static void ivRemonta(bool manterCanal) {
    // ivVis pode ser da lista anterior (os canais acabaram de mudar): o foco volta pelo canal que está tocando
    int antes = ivCanal; const LumeCanal* f = ivItem(ivCanal);
    std::string url = !ivTocando.empty() ? ivTocando : f ? f->url : "";
    ivMontaGrupos(); ivMontaCanais(); int novo = manterCanal ? imax(0, imin(antes, (int)ivVis.size() - 1)) : 0;
    if (manterCanal) for (int i = 0; i < (int)ivVis.size(); i++) if (const LumeCanal* c = ivItem(i)) if (c->url == url) { novo = i; break; }
    ivCanal = novo; dirty = true;
}
static void ivEmDia() { if (lume_iptv_versao() != ivVer) { ivVer = lume_iptv_versao(); ivRemonta(true); } }   // antes de usar ivVis
static const LumeCanal* ivCanalFoco() { return ivItem(ivCanal); }
static bool ivFalhou() { return ivEstado == LUME_IPTV_ERRO || ivEstado == LUME_IPTV_FIM; }

// ---------------------------------------------------------------- tocar
static void ivPara() { if (!ivTocando.empty()) lume_iptv_parar(); ivTocando.clear(); ivTocandoCanal = -1; ivEstado = LUME_IPTV_PARADO; ivAviso[0] = 0; dirty = true; }
static void ivToca(const LumeCanal& c) {
    lume_iptv_tocar(c); ivTocando = c.url; ivTocandoCanal = ivCanal; ivEstado = LUME_IPTV_ABRINDO; ivAviso[0] = 0; ivVideoVer = 0;
    if (ivVideo.px) for (int i = 0; i < ivVideo.w * ivVideo.h; i++) ivVideo.px[i] = 0xFF000000u;
    ivVideo.id = serieNova(); dirty = true;
}
static void ivAbreCheia() {
    const LumeCanal* c = ivCanalFoco(); if (!c) return;
    ivCheia = true; ivFaixaMs = 4500; if (ivTocando != c->url || ivFalhou()) ivToca(*c);
    lume_iptv_visto(c->url); dirty = true;
}
static void ivTrocaCheia(int d) {
    if (ivVis.empty()) return; ivCanal = (ivCanal + d + (int)ivVis.size()) % (int)ivVis.size();
    const LumeCanal* c = ivCanalFoco(); ivToca(*c); lume_iptv_visto(c->url); ivFaixaMs = 4500;
}
// Fim do episódio: o próximo da temporada; no último, o primeiro da temporada seguinte
static bool ivProximoEpisodio() {
    if (ivSecao != IVS_SERIES || ivSerie < 0) return false;
    if (ivCanal + 1 < (int)ivVis.size()) { ivTrocaCheia(1); return true; }
    if (ivGrupo + 1 >= (int)ivGrupos.size()) return false;
    ivGrupo++; ivMontaCanais(); if (ivVis.empty()) return false; ivCanal = 0; ivTopoC = 0;
    const LumeCanal* c = ivCanalFoco(); ivToca(*c); lume_iptv_visto(c->url); ivFaixaMs = 4500; return true;
}
static void IvColsTam();
// Anterior: o de antes na temporada; no primeiro, o último da temporada anterior
static bool ivEpisodioAnterior() {
    if (ivSecao != IVS_SERIES || ivSerie < 0) return false;
    if (ivCanal > 0) { ivTrocaCheia(-1); return true; }
    if (ivGrupo <= 0) return false;
    ivGrupo--; ivMontaCanais(); if (ivVis.empty()) return false; ivCanal = (int)ivVis.size() - 1;
    const LumeCanal* c = ivCanalFoco(); ivToca(*c); lume_iptv_visto(c->url); ivFaixaMs = 4500; return true;
}
// Filme e episódio em tela cheia: as setas nunca trocam de filme. Para os lados voltam 10 s ou avançam 30 s; cima e
// baixo mudam o volume. X mostra os botões (foco em Pausar); somem sozinhos em 5 s com o filme rodando e ficam com ele
// pausado. Bola com os botões abertos só esconde. Os canais ao vivo seguem trocando com cima e baixo.
enum { IVB_ANTERIOR, IVB_VOLTA, IVB_PAUSA, IVB_FRENTE, IVB_PROXIMO };
static bool ivCtrl = false; static int ivCtrlSel = 0, ivCtrlMs = 0, ivCtrlSeg = -1;
static int ivBotoes(int* b) {
    int n = 0; bool ep = ivSecao == IVS_SERIES && ivSerie >= 0;
    if (ep) b[n++] = IVB_ANTERIOR; b[n++] = IVB_VOLTA; b[n++] = IVB_PAUSA; b[n++] = IVB_FRENTE; if (ep) b[n++] = IVB_PROXIMO; return n;
}
static const char* ivBotaoNome(int k) {
    return k == IVB_ANTERIOR ? "Episódio anterior" : k == IVB_VOLTA ? "10 s para trás" : k == IVB_PAUSA ? (lume_iptv_pausado() ? "Continuar" : "Pausar") : k == IVB_FRENTE ? "30 s para frente" : "Próximo episódio";
}
static void ivVolume(int d) { int v = iclamp(lume_iptv_volume_atual() + d, 0, 100); lume_iptv_volume(v); char t[40]; snprintf(t, sizeof t, "Volume %d%%", v); toast(t); }
static void ivSaiCheia() { ivCheia = false; ivFaixaMs = 0; ivCtrl = false; IvColsTam(); }
static void ivFilmePress(int b) {
    const LumeCanal* c = ivCanalFoco();
    if (b == LB_TRIANGLE) { if (c) { lume_iptv_favorito_troca(c->url); toast(lume_iptv_favorito(c->url) ? "Guardado nos favoritos" : "Tirado dos favoritos"); } return; }
    if (ivFalhou()) {   // acabou ou deu erro: X de novo, Bola sai
        ivCtrl = false;
        if (b == LB_CROSS && c) { ivToca(*c); ivFaixaMs = 4500; } else if (b == LB_CIRCLE) ivSaiCheia();
        return;
    }
    if (ivCtrl) {
        int bt[5], n = ivBotoes(bt); ivCtrlSel = iclamp(ivCtrlSel, 0, n - 1); ivCtrlMs = 5000;
        if (b == LB_CIRCLE) ivCtrl = false;
        else if (b == LB_LEFT) ivCtrlSel = imax(0, ivCtrlSel - 1);
        else if (b == LB_RIGHT) ivCtrlSel = imin(n - 1, ivCtrlSel + 1);
        else if (b == LB_UP || b == LB_DOWN) ivVolume(b == LB_UP ? 10 : -10);
        else if (b == LB_CROSS) {
            int k = bt[ivCtrlSel];
            if (k == IVB_PAUSA) lume_iptv_pausa(!lume_iptv_pausado());
            else if (k == IVB_VOLTA || k == IVB_FRENTE) lume_iptv_pular(k == IVB_VOLTA ? -10 : 30);
            else if (k == IVB_ANTERIOR) { if (!ivEpisodioAnterior()) toast("Este é o primeiro episódio"); }
            else if (!ivProximoEpisodio()) toast("Este é o último episódio");
        }
        return;
    }
    if (b == LB_CROSS) { int bt[5], n = ivBotoes(bt); ivCtrl = true; ivCtrlMs = 5000; for (int i = 0; i < n; i++) if (bt[i] == IVB_PAUSA) ivCtrlSel = i; }
    else if (b == LB_CIRCLE) ivSaiCheia();
    else if (b == LB_LEFT || b == LB_RIGHT) { lume_iptv_pular(b == LB_LEFT ? -10 : 30); toast(b == LB_LEFT ? "10 s para trás" : "30 s para frente"); }
    else if (b == LB_UP || b == LB_DOWN) ivVolume(b == LB_UP ? 10 : -10);
}
static void iptvSaiu() { ivPara(); ivCheia = false; ivCtrl = false; ivJanListas = false; ivTeclado = false; }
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
static void IvColsTam() { IvCols k = ivCols(); ivVideoTam(k.vw, k.vh); }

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
    if (ivCtrl && (!ivCheia || ivSecao == IVS_VIVO || ivFalhou())) { ivCtrl = false; suja = true; }
    if (ivCtrl) {
        if (!lume_iptv_pausado()) { ivCtrlMs -= dt; if (ivCtrlMs <= 0) { ivCtrl = false; suja = true; } }
        double pos = 0, dur = 0; if (lume_iptv_tempo(&pos, &dur) && (int)pos != ivCtrlSeg) { ivCtrlSeg = (int)pos; suja = true; }
    }
    if (ivCheia && ivEstado == LUME_IPTV_FIM && ivProximoEpisodio()) suja = true;
    if (!ivDentro) { if (!ivTocando.empty()) ivPara(); ivParadoMs = 0; return suja; }   // na aba TV, fora do modo TV: nada toca
    // filmes e séries não têm prévia: fora da tela cheia, nada toca
    if (ivSecao != IVS_VIVO) { if (!ivCheia && !ivTocando.empty()) ivPara(); return suja; }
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
// Capa de filme ou série (em pé, 2:3): a imagem inteira no fundo escuro, ou as iniciais
static void ivCapa(const LumeCanal& c, int x, int y, int w, int h, int r) {
    fillRound(x, y, w, h, r, T->claro ? T->dica : T->carvao);
    if (const Img* im = ivLogo(c.logo)) {
        float kw = (float)w / im->w, kh = (float)h / im->h, k = kw < kh ? kw : kh; int dw = imax(1, (int)(im->w * k)), dh = imax(1, (int)(im->h * k));
        drawImgEsc(*im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh, dw >= w - 2 && dh >= h - 2 ? r : 0);
        return;
    }
    const std::string& n = c.tipo == LUME_M3U_EPISODIO ? c.serie : c.nome;
    char ini[8] = ""; int q = 0; for (const char* p = n.c_str(); *p && q < 2; p++) if ((*p >= 'A' && *p <= 'Z') || (*p >= 'a' && *p <= 'z') || (*p >= '0' && *p <= '9')) ini[q++] = (char)(*p >= 'a' && *p <= 'z' ? *p - 32 : *p);
    ini[q] = 0; int fid = w >= 160 ? LF_L58 : w >= 80 ? LF_M36 : LF_M24; drawTextC(fid, x + w / 2, textYCenter(fid, y, h), ini, T->apoio);
}
static const char* IV_INICIO[4] = {"TV ao vivo", "Filmes", "Séries", "Listas"};
static void ivInicioTexto(SB& t, int i) {
    t.clear();
    if (i == 0) { ivNumero(t, ivNTipo[0]); t.s(ivNTipo[0] == 1 ? " canal" : " canais"); }
    else if (i == 1) { ivNumero(t, ivNTipo[1]); t.s(ivNTipo[1] == 1 ? " filme" : " filmes"); }
    else if (i == 2) { ivNumero(t, (int)ivSeries.size()); t.s(ivSeries.size() == 1 ? " série" : " séries"); }
    else { t.i((int)lume_iptv_listas().size()).s(lume_iptv_listas().size() == 1 ? " lista" : " listas"); }
}
// Início: quatro cartões grandes. X entra; o de Listas abre a janela das listas (o mesmo que OPTIONS).
static void ivDesenhaInicio() {
    SB t; const int ic[4] = {IC_TELA, IC_PLAY, IC_LINHAS, IC_OPCOES}; const int g = estreita() ? 24 : 32;
    int w = (LARG() - 3 * g) / 4, h = estreita() ? 470 : 520, y = CORPO_Y + 40;
    for (int i = 0; i < 4; i++) {
        int x = MX() + i * (w + g); bool f = i == ivInicioSel;
        fillRound(x, y, w, h, 36, f ? (T->claro ? T->dica : T->chapa2) : T->chapa);
        if (f) { fillRound(x, y, w, 10, 5, T->brasa); strokeRound(x - 4, y - 4, w + 8, h + 8, 40, 4, T->luz); }
        drawIcone(ic[i], x + w / 2, y + h / 2 - 90, estreita() ? 96 : 120, f ? T->luz : T->apoio, 28);
        drawTextFitC(LF_L40, x + w / 2, y + h / 2 + 10, IV_INICIO[i], T->texto, w - 40);
        ivInicioTexto(t, i); drawTextFitC(LF_R28, x + w / 2, y + h / 2 + 76, t.b, T->apoio, w - 40);
        if (i == 2 && ivNTipo[2]) { t.clear(); ivNumero(t, ivNTipo[2]); t.s(" episódios"); drawTextFitC(LF_R24, x + w / 2, y + h / 2 + 120, t.b, withA(T->apoio, 190), w - 40); }
        marcaLinha(x, y, w, h, IV_INICIO[i]);
    }
    wrapText(LF_R24, SW / 2, y + h + 56, "Os filmes e as séries ficam separados dos canais, cada um com as pastas da sua lista.", withA(T->apoio, 210), LARG() - 200, 34, 2, true, 1);
}
// Aba TV, fora do modo TV: o que tem nas listas e o botão Entrar na TV (X). L1/R1 seguem trocando de aba.
static void ivDesenhaEntrada() {
    int w = imin(1100, LARG()), x = (SW - w) / 2, y = CORPO_Y + 40, h = 520; SB t;
    fillRound(x, y, w, h, 32, T->chapa); drawIcone(IC_TELA, SW / 2, y + 110, 88, T->luz, 22);
    drawTextFitC(LF_L58, SW / 2, y + 190, "Lume TV", T->texto, w - 96);
    t.clear(); if (ivNTipo[0]) { ivNumero(t, ivNTipo[0]); t.s(ivNTipo[0] == 1 ? " canal ao vivo" : " canais ao vivo"); }
    if (ivNTipo[1]) { if (t.n) t.s("  \xE2\x80\xA2  "); ivNumero(t, ivNTipo[1]); t.s(ivNTipo[1] == 1 ? " filme" : " filmes"); }
    if (!ivSeries.empty()) { if (t.n) t.s("  \xE2\x80\xA2  "); ivNumero(t, (int)ivSeries.size()); t.s(ivSeries.size() == 1 ? " série" : " séries"); }
    drawTextFitC(LF_R28, SW / 2, y + 262, t.b, T->apoio, w - 96);
    wrapText(LF_R24, SW / 2, y + 316, "Lá dentro, L1 e R1 passam por TV ao vivo, Filmes e Séries. A Bola volta para cá.", withA(T->apoio, 210), w - 140, 34, 2, true, 1);
    acaoJanela(SW / 2 - 200, y + h - 108, 400, 72, "Entrar na TV", true);
}
static void ivDetalhe(const IvCols& k, const LumeCanal& c) {
    int x = k.px + 24, w = k.pw - 48, pw = imin(w, estreita() ? 260 : 300), ph = pw * 3 / 2, y = k.y + 24; SB t;
    const IvSerie* s = ivNasSeries() && ivCanal < (int)ivVis.size() ? &ivSeries[ivVis[ivCanal]] : nullptr;
    bool ep = !s && c.tipo == LUME_M3U_EPISODIO;
    if (ep && c.logo.empty() && ivSerie >= 0 && ivSerie < (int)ivSeries.size()) ivCapa(lume_iptv_canais()[ivSeries[ivSerie].capa], x, y, pw, ph, 20);
    else ivCapa(c, x, y, pw, ph, 20);
    y += ph + 26;
    y += wrapText(LF_L40, x, y, s ? s->nome.c_str() : c.nome.c_str(), T->texto, w, 52, 2, true) * 52 + 8;
    t.clear();
    if (s) { t.i(s->temporadas).s(s->temporadas == 1 ? " temporada  •  " : " temporadas  •  "); ivNumero(t, (int)s->eps.size()); t.s(s->eps.size() == 1 ? " episódio" : " episódios"); }
    else if (ep) { t.s("Temporada ").i(c.temporada); if (c.episodio > 0) t.s("  •  Episódio ").i(c.episodio); }
    else t.s("Filme");
    drawTextFit(LF_R28, x, y, t.b, T->luz, w); y += 44;
    drawTextFit(LF_R24, x, y, s ? s->grupo.c_str() : c.grupo.c_str(), T->apoio, w); y += 44;
    const char* dica = s ? "X abre a série. As temporadas ficam à esquerda." : ep ? "X assiste em tela cheia. No fim, o próximo episódio começa sozinho." : "X assiste em tela cheia.";
    if (y < k.y + k.h - 90) wrapText(LF_R24, x, k.y + k.h - 84, dica, withA(T->apoio, 200), w, 32, 2, true);
}
static void desenhaIPTV() {
    ivEmDia();
    const std::vector<LumeCanal>& C = lume_iptv_canais(); IvCols k = ivCols(); SB t;
    const char* titulo = ivSecao == IVS_FILMES ? "Filmes" : ivSecao == IVS_SERIES ? (ivSerie >= 0 && ivSerie < (int)ivSeries.size() ? ivSeries[ivSerie].nome.c_str() : "Séries") : ivSecao == IVS_INICIO ? "TV" : "TV ao vivo";
    drawTextFit(LF_L64, MX(), textYCenter(LF_L64, 120, 56), C.empty() ? "TV ao vivo" : titulo, T->texto, LARG() / 2 + 40);
    t.clear(); if (lume_iptv_baixando()) t.s("Atualizando as listas…  •  ");
    if (ivSecao == IVS_FILMES) { ivNumero(t, ivNTipo[1]); t.s(ivNTipo[1] == 1 ? " filme" : " filmes"); }
    else if (ivSecao == IVS_SERIES && ivSerie >= 0 && ivSerie < (int)ivSeries.size()) { const IvSerie& s = ivSeries[ivSerie]; t.i(s.temporadas).s(s.temporadas == 1 ? " temporada  •  " : " temporadas  •  "); ivNumero(t, (int)s.eps.size()); t.s(s.eps.size() == 1 ? " episódio" : " episódios"); }
    else if (ivSecao == IVS_SERIES) { ivNumero(t, (int)ivSeries.size()); t.s(ivSeries.size() == 1 ? " série  •  " : " séries  •  "); ivNumero(t, ivNTipo[2]); t.s(" episódios"); }
    else if (ivSecao == IVS_VIVO) { ivNumero(t, ivNTipo[0]); t.s(ivNTipo[0] == 1 ? " canal" : " canais"); }
    else { ivNumero(t, (int)C.size()); t.s(" itens"); }
    t.s("  •  "); t.i((int)lume_iptv_listas().size()).s(lume_iptv_listas().size() == 1 ? " lista" : " listas");
    drawTextFitR(LF_R24, SW - MX(), textYCenter(LF_R24, 120, 56), t.b, lume_iptv_baixando() ? T->luz : T->apoio, LARG() / 2 - 80);
    if (C.empty()) { ivVazio(k); return; }
    if (!ivDentro) { ivDesenhaEntrada(); return; }
    if (ivSecao == IVS_INICIO) { ivDesenhaInicio(); return; }
    if (ivGrupos.empty()) return;
    const bool vivo = ivSecao == IVS_VIVO, nasSeries = ivNasSeries();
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
        const char* m = g.tipo == IVG_FAV ? (vivo ? "Nenhum favorito ainda. Aperte Triângulo num canal para guardar aqui." : "Nenhum favorito ainda. Aperte Triângulo para guardar aqui.")
                      : g.tipo == IVG_VISTOS ? (vivo ? "Os canais que você abrir em tela cheia aparecem aqui." : "O que você assistir aparece aqui.")
                      : g.tipo == IVG_BUSCA ? "Nada com esse nome." : "Nada nesta pasta.";
        wrapText(LF_R24, k.cx + k.cw / 2, k.y + k.h / 2 - 40, m, T->apoio, k.cw - 80, 36, 3, true, 1);
    }
    bool mostraGrupo = ivGrupos[iclamp(ivGrupo, 0, ng - 1)].tipo != IVG_LISTA && ivGrupos[iclamp(ivGrupo, 0, ng - 1)].tipo != IVG_TEMPORADA;
    for (int i = ivTopoC; i < nc && i < ivTopoC + ccabe; i++) {
        const LumeCanal* pc = ivItem(i); if (!pc) continue; const LumeCanal& c = *pc;
        int y = k.y + 12 + (i - ivTopoC) * (ch + cg), x = k.cx + 12, w = k.cw - 24; bool foco = i == ivCanal, ativo = foco && ivZona == 1;
        if (foco) fillRound(x, y, w, ch, 20, ativo ? (T->claro ? T->dica : T->chapa2) : withA(T->chapa2, 140));
        int tx;
        if (vivo) { ivLogoBox(c, x + 12, y + 10, ch - 20, 14); tx = x + 12 + ch - 20 + 20; }
        else { int ph = ch - 16, pw = ph * 2 / 3; ivCapa(c, x + 14, y + 8, pw, ph, 10); tx = x + 14 + pw + 22; }
        const IvSerie* s = nasSeries ? &ivSeries[ivVis[i]] : nullptr;
        int fav = s ? ivSerieFav(*s) : lume_iptv_favorito(c.url), dir = x + w - 20 - (fav ? 40 : 0);
        if (fav) drawIcone(IC_ESTRELA, x + w - 34, y + ch / 2, 26, T->luz, 26);
        if (vivo && ivTocando == c.url && !ivCheia && ivEstado == LUME_IPTV_TOCANDO) { fillRound(dir - 14, y + ch / 2 - 7, 14, 14, 7, Col{220, 38, 38, 255}); dir -= 28; }
        SB nome; nome.clear();
        if (s) nome.s(s->nome.c_str()); else if (c.tipo == LUME_M3U_EPISODIO && ivSerie >= 0 && c.episodio > 0) nome.s("Episódio ").i(c.episodio); else nome.s(c.nome.c_str());
        drawTextFit(LF_M28, tx, y + 14, nome.b, T->texto, dir - tx);
        t.clear();
        if (s) { t.i(s->temporadas).s(s->temporadas == 1 ? " temporada  •  " : " temporadas  •  "); ivNumero(t, (int)s->eps.size()); t.s(s->eps.size() == 1 ? " episódio" : " episódios"); if (mostraGrupo) t.s("  •  ").s(s->grupo.c_str()); }
        else if (c.tipo == LUME_M3U_EPISODIO && ivSerie >= 0) t.s(c.nome.c_str());
        else if (mostraGrupo) t.s(c.grupo.c_str()); else if (vivo) { t.s("Canal "); t.i(i + 1); } else t.s(c.grupo.c_str());
        drawTextFit(LF_R24, tx, y + 52, t.b, T->apoio, dir - tx); marcaLinha(x, y, w, ch, nome.b);
        if (ativo) strokeRound(x - 3, y - 3, w + 6, ch + 6, 23, 3, T->luz);
    }
    rolagem(k.cx + k.cw - 9, k.y + 16, k.h - 32, (float)ivTopoC, ccabe, nc);
    // prévia (TV ao vivo) ou capa e detalhes (filmes e séries)
    fillRound(k.px, k.y, k.pw, k.h, 28, T->chapa);
    const LumeCanal* c = ivCanalFoco();
    if (!vivo) { if (c) ivDetalhe(k, *c); return; }
    fillRound(k.vx, k.vy, k.vw, k.vh, 18, C_PRETO);
    bool tocando = c && ivTocando == c->url;
    if (tocando && ivEstado == LUME_IPTV_TOCANDO && ivVideo.px && ivVideo.w == k.vw) drawImg(ivVideo, k.vx, k.vy, 18);
    else if (c) {
        int s = imin(k.vh - 90, 150); ivLogoBox(*c, k.vx + (k.vw - s) / 2, k.vy + (k.vh - s) / 2 - 24, s, 24);
        const char* m = !tocando ? "A prévia começa em instantes" : ivFalhou() ? ivAviso : "Abrindo o canal…";
        drawTextFitC(LF_R24, k.vx + k.vw / 2, k.vy + k.vh - 54, m, tocando && ivFalhou() ? Col{255, 140, 130, 255} : Col{200, 190, 180, 255}, k.vw - 40);
    }
    if (!c) return;
    int y = k.vy + k.vh + 26, x = k.px + 24, w = k.pw - 48;
    if (tocando && ivEstado == LUME_IPTV_TOCANDO) { ivAoVivo(x, y); y += 50; }
    y += wrapText(LF_L40, x, y, c->nome.c_str(), T->texto, w, 52, 2, true) * 52 + 8;
    drawTextFit(LF_R24, x, y, c->grupo.c_str(), T->apoio, w); y += 44;
    if (tocando && ivFalhou()) y += wrapText(LF_R24, x, y, ivAviso, T->erro, w, 34, 3, true) * 34 + 10;
    if (y < k.y + k.h - 90) wrapText(LF_R24, x, k.y + k.h - 84, "X assiste em tela cheia. Lá, cima e baixo trocam de canal.", withA(T->apoio, 200), w, 32, 2, true);
}
static void ivHora(SB& t, double s) { int k = (int)s; if (k < 0) k = 0; if (k >= 3600) t.i(k / 3600).s(":").s(k / 60 % 60 < 10 ? "0" : ""); t.i(k / 60 % 60).s(":").s(k % 60 < 10 ? "0" : "").i(k % 60); }
// Botões do filme e do episódio: nome, onde está, barra e a fileira de botões (foco na cor da brasa)
static void ivDesenhaBotoes(const LumeCanal& c) {
    int bt[5], n = ivBotoes(bt); ivCtrlSel = iclamp(ivCtrlSel, 0, n - 1);
    int h = 270, y = SH - h - 40, x = MX(), w = LARG(); SB t;
    fillRound(x, y, w, h, 32, withA(Col{12, 10, 9, 255}, 230)); strokeRound(x, y, w, h, 32, 2, withA(T->luz, 120));
    int tx = x + 36, dir = x + w - 36; double pos = 0, dur = 0; bool sabe = lume_iptv_tempo(&pos, &dur) != 0;
    t.clear(); if (sabe) { ivHora(t, pos); if (dur > 0) { t.s(" / "); ivHora(t, dur); } }
    if (t.n) drawTextR(LF_R28, dir, y + 34, t.b, Col{220, 210, 200, 255});
    SB nome; nome.clear(); nome.s(c.nome.c_str());
    if (c.tipo == LUME_M3U_EPISODIO && ivSecao == IVS_SERIES) { nome.clear(); nome.s(c.serie.empty() ? c.nome.c_str() : c.serie.c_str()); nome.s("  •  T").i(c.temporada); if (c.episodio > 0) nome.s(" E").i(c.episodio); }
    drawTextFit(LF_L40, tx, y + 28, nome.b, C_BRANCO, dir - tx - 320);
    int by = y + 96; fillRound(tx, by, dir - tx, 10, 5, withA(C_BRANCO, 60));
    if (sabe && dur > 0) { double r = pos / dur; if (r > 1) r = 1; int f = (int)((dir - tx) * r); if (f > 0) fillRound(tx, by, imax(10, f), 10, 5, T->brasa); }
    int gap = 16, bw[5], tot = 0; for (int i = 0; i < n; i++) { bw[i] = textW(LF_R24, ivBotaoNome(bt[i])) + 44; tot += bw[i] + (i ? gap : 0); }
    if (tot > dir - tx) { int cada = (dir - tx - gap * (n - 1)) / n; tot = 0; for (int i = 0; i < n; i++) { bw[i] = cada; tot += cada + (i ? gap : 0); } }
    int bx = x + (w - tot) / 2, yy = by + 44, bh = 68;
    for (int i = 0; i < n; i++) {
        bool f = i == ivCtrlSel;
        fillRound(bx, yy, bw[i], bh, 34, f ? T->brasa : withA(C_BRANCO, 34));
        if (f) strokeRound(bx - 4, yy - 4, bw[i] + 8, bh + 8, 38, 3, T->luz);
        drawTextFitC(LF_R24, bx + bw[i] / 2, yy + 18, ivBotaoNome(bt[i]), C_BRANCO, bw[i] - 20);
        bx += bw[i] + gap;
    }
    drawTextFitC(LF_R24, SW / 2, y + h - 40, "Setas escolhem  •  X aperta  •  Cima e baixo: volume  •  Bola esconde", Col{200, 190, 180, 255}, w - 80);
}
// Tela cheia: só o vídeo; a faixa com logo e nome aparece ao trocar de canal (e com qualquer botão)
static void desenhaIPTVCheia() {
    ivEmDia();
    fillRect(0, 0, SW, SH, C_PRETO); const LumeCanal* c = ivCanalFoco();
    if (ivEstado == LUME_IPTV_TOCANDO && ivVideo.px && ivVideo.w == SW) drawImg(ivVideo, 0, 0, 0);
    else if (c) {
        ivLogoBox(*c, SW / 2 - 90, SH / 2 - 150, 180, 32);
        drawTextFitC(LF_L40, SW / 2, SH / 2 + 60, c->nome.c_str(), C_BRANCO, SW - 200);
        bool vivo = ivSecao == IVS_VIVO;
        if (ivFalhou()) {
            const char* m = ivEstado == LUME_IPTV_FIM && !vivo ? (ivSecao == IVS_FILMES ? "O filme terminou." : "Este foi o último episódio.") : ivAviso;
            wrapText(LF_R28, SW / 2, SH / 2 + 130, m, ivEstado == LUME_IPTV_FIM ? Col{230, 220, 210, 255} : Col{255, 150, 140, 255}, imin(1100, SW - 200), 40, 3, true, 1);
            drawTextFitC(LF_R24, SW / 2, SH / 2 + 260, vivo ? "X tenta de novo  •  Cima e baixo trocam de canal  •  Bola volta" : ivEstado == LUME_IPTV_FIM ? "X assiste de novo  •  Bola volta" : "X tenta de novo  •  Bola volta", Col{200, 190, 180, 255}, SW - 200);
        }
        else drawTextFitC(LF_R28, SW / 2, SH / 2 + 130, vivo ? "Abrindo o canal…" : "Abrindo…", Col{200, 190, 180, 255}, SW - 200);
    }
    if (c && ivCtrl && ivSecao != IVS_VIVO && !ivFalhou()) { ivDesenhaBotoes(*c); return; }
    if (!c || (ivFaixaMs <= 0 && ivEstado == LUME_IPTV_TOCANDO)) return;
    int h = 190, y = SH - h - 40, x = MX(), w = LARG(); SB t;
    fillRound(x, y, w, h, 32, withA(Col{12, 10, 9, 255}, 225)); strokeRound(x, y, w, h, 32, 2, withA(T->luz, 120));
    ivLogoBox(*c, x + 28, y + 28, h - 56, 24);
    int tx = x + 28 + h - 56 + 32, dir = x + w - 36;
    t.clear(); t.i(ivCanal + 1).s(" de "); ivNumero(t, (int)ivVis.size()); drawTextR(LF_R24, dir, y + 32, t.b, Col{200, 190, 180, 255});
    if (ivEstado == LUME_IPTV_TOCANDO && ivSecao == IVS_VIVO) ivAoVivo(tx, y + 28);
    drawTextFit(LF_L58, tx, y + 64, c->nome.c_str(), C_BRANCO, dir - tx - 200);
    t.clear();
    if (c->tipo == LUME_M3U_EPISODIO && ivSecao == IVS_SERIES) { t.s("Temporada ").i(c->temporada); if (c->episodio > 0) t.s("  •  Episódio ").i(c->episodio); }
    else t.s(c->grupo.c_str());
    if (lume_iptv_favorito(c->url)) t.s("  •  Favorito");
    int dicasW = imin(560, (dir - tx) / 2);   // em 4:3 o grupo e as dicas dividem a linha sem encostar
    drawTextFit(LF_R24, tx, y + 140, t.b, Col{200, 190, 180, 255}, dir - tx - dicasW - 40);
    drawTextFitR(LF_R24, dir, y + 140, ivSecao != IVS_VIVO ? "X mostra os botões  •  Lados: 10 s e 30 s  •  Bola volta" : "Cima e baixo trocam  •  Triângulo favorita  •  Bola volta", Col{200, 190, 180, 255}, dicasW);
}
static const char* ivEspecial(int k) { return k == 0 ? (ivTPag == 1 ? "abc" : "ABC") : k == 1 ? (ivTPag == 2 ? "abc" : "#+=") : k == 2 ? (ivTecEndereco ? "http://" : "Espaço") : k == 3 ? "Apagar" : ivTecEndereco ? "Adicionar" : "Pronto"; }
static void iptvJanela() {
    if (ivTeclado) {
        Tecla5 U[5]; for (int k = 0; k < 5; k++) U[k] = Tecla5{ivEspecial(k), k * 2, k * 2 + 2, -1, k == 4};
        Jan j = janela(tecladoLarg() + 112, 44 + 62 + 100 + 5 * 68 + 76, ivTecEndereco ? "Endereço da lista de canais" : ivSecao == IVS_FILMES ? "Buscar filme" : ivSecao == IVS_SERIES ? "Buscar série" : "Buscar canal", 0, jv());
        campo(j.cx, j.cy, j.cw, 72, ivTexto, ivTecEndereco ? "http://servidor/lista.m3u" : ivSecao == IVS_FILMES ? "Nome do filme" : ivSecao == IVS_SERIES ? "Nome da série" : "Nome do canal", true);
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
    if (lume_iptv_canais().empty()) { dica(B_X, "Adicionar lista"); dica(B_OPT, "Listas"); return; }
    if (!ivDentro) { dica(B_X, "Entrar na TV"); dica(B_OPT, "Listas"); return; }
    if (ivSecao == IVS_INICIO) { dica(B_X, "Entrar"); dica(B_OPT, "Listas"); dica(B_BOLA, "Sair da TV"); return; }
    bool temporadas = ivSecao == IVS_SERIES && ivSerie >= 0;
    if (ivZona == 0) {
        dica(B_X, ivSecao == IVS_FILMES ? "Ver filmes" : ivSecao == IVS_SERIES ? (temporadas ? "Ver episódios" : "Ver séries") : "Ver canais");
        if (!temporadas) dica(B_QUAD, "Buscar");
        dica(B_OPT, "Listas"); if (temporadas) dica(B_BOLA, "Séries"); else if (ivTemInicio()) dica(B_BOLA, "Início"); else dica(B_BOLA, "Sair da TV");
        return;
    }
    if (const LumeCanal* c = ivCanalFoco()) {
        bool fav = ivNasSeries() ? ivSerieFav(ivSeries[ivVis[ivCanal]]) : lume_iptv_favorito(c->url);
        dica(B_X, ivSecao == IVS_VIVO ? "Tela cheia" : ivNasSeries() ? "Abrir" : "Assistir"); dica(B_TRI, fav ? "Tirar dos favoritos" : "Favoritar");
    }
    if (!temporadas) dica(B_QUAD, "Buscar");
    dica(B_OPT, "Listas"); dica(B_BOLA, temporadas ? "Temporadas" : ivSecao == IVS_VIVO ? "Grupos" : "Pastas");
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
// Entra numa seção pelo cartão do início (3 = a janela das listas)
static void ivEntraSecao(int s) {
    ivPara(); ivSecao = s; ivSerie = -1; ivGrupos.clear(); ivGrupo = 0; ivZona = 0; ivTopoG = ivTopoC = 0; ivParadoMs = 0;
    if (ivBusca[0]) { ivBusca[0] = 0; ivTexto[0] = 0; }
    ivRemonta(false);
}
static void ivEntra(int i) {
    if (i == 3) { ivJanListas = true; ivConfirma = -1; return; }
    int n = i == 0 ? ivNTipo[0] : i == 1 ? ivNTipo[1] : ivNTipo[2];
    if (!n) { toast(i == 0 ? "Esta lista não tem canais ao vivo" : i == 1 ? "Esta lista não tem filmes" : "Esta lista não tem séries"); return; }
    ivEntraSecao(i == 0 ? IVS_VIVO : i == 1 ? IVS_FILMES : IVS_SERIES);
}
// Seções que esta lista tem, na ordem do topo
static int ivSecoes(int* s) {
    int n = 0; if (lume_iptv_canais().empty()) return 0;
    if (ivTemInicio()) s[n++] = IVS_INICIO; if (ivNTipo[0]) s[n++] = IVS_VIVO; if (ivNTipo[1]) s[n++] = IVS_FILMES; if (ivNTipo[2]) s[n++] = IVS_SERIES;
    return n;
}
static void ivSairTv() { ivPara(); ivCheia = false; ivDentro = false; dirty = true; }   // volta para a aba TV, onde L1/R1 trocam de aba
static void ivSecaoPasso(int d) {
    int s[4], n = ivSecoes(s), k = -1; for (int i = 0; i < n; i++) if (s[i] == ivSecao) k = i;
    if (k < 0 || k + d < 0 || k + d >= n) { setTab(navTabStep(TAB_IPTV, d)); return; }
    if (s[k + d] == IVS_INICIO) { ivPara(); ivSecao = IVS_INICIO; ivSerie = -1; if (ivBusca[0]) { ivBusca[0] = 0; ivTexto[0] = 0; } ivRemonta(false); }
    else ivEntraSecao(s[k + d]);
}
static const char* ivSecaoNome(int s) { return s == IVS_INICIO ? "Início" : s == IVS_VIVO ? "TV ao vivo" : s == IVS_FILMES ? "Filmes" : "Séries"; }
// Topo da TV: marca, as seções (pílula na escolhida), a busca sempre à vista e a dica de como sair
static void iptvTopo() {
    const int y = 24, h = 64, cy = y + h / 2; bool e = estreita(); int x = MX(), f = e ? LF_M24 : LF_M28, pad = e ? 16 : 24;
    drawMarca(x, cy - 21, 42); x = drawText(LF_M36, x + 48, textYCenter(LF_M36, y, h), "Lume TV", T->texto) + (e ? 22 : 40);
    int s[4], n = ivSecoes(s);
    for (int i = 0; i < n; i++) {
        const char* nome = ivSecaoNome(s[i]); int w = textW(f, nome) + 2 * pad; bool at = s[i] == ivSecao;
        if (at) fillRound(x, cy - 30, w, 60, 30, T->brasa);
        drawTextC(f, x + w / 2, textYCenter(f, cy - 30, 60), nome, at ? T->sobreBrasa : T->apoio); marcaControle(x, cy - 30, w, 60, nome); x += w + 4;
    }
    // busca: o que foi buscado, ou o convite; fica apagada onde não dá para buscar (início e temporadas)
    bool pode = n && ivSecao != IVS_INICIO && !(ivSecao == IVS_SERIES && ivSerie >= 0);
    int bw = e ? 330 : 460, bx = SW - MX() - bw; if (bx < x + 16) { bw -= x + 16 - bx; bx = x + 16; }
    if (bw < 160) return;
    fillRound(bx, cy - 30, bw, 60, 30, T->chapa); strokeRound(bx, cy - 30, bw, 60, 30, 2, ivBusca[0] ? T->luz : withA(T->linha, 200));
    drawIcone(IC_BUSCA, bx + 34, cy, 26, pode ? T->luz : withA(T->apoio, 140), 26);
    if (ivBusca[0]) drawTextFit(LF_R24, bx + 62, textYCenter(LF_R24, cy - 30, 60), ivBusca, T->texto, bw - 80);
    else {
        int fw = drawText(LF_R24, bx + 62, textYCenter(LF_R24, cy - 30, 60), "Buscar", pode ? T->apoio : withA(T->apoio, 140));
        if (pode) drawTextFitR(LF_R24, bx + bw - 24, textYCenter(LF_R24, cy - 30, 60), "Quadrado", withA(T->apoio, 170), bx + bw - 24 - fw - 20);
    }
}
// Abre a série em foco: as temporadas à esquerda, os episódios da primeira no meio
static void ivAbreSerie() {
    if (!ivNasSeries() || ivCanal >= (int)ivVis.size()) return;
    ivVoltaGrupo = ivGrupo; ivVoltaCanal = ivCanal; ivSerie = ivVis[ivCanal]; ivGrupos.clear(); ivGrupo = 0;
    ivRemonta(false); ivZona = 1; ivCanal = 0; ivTopoG = ivTopoC = 0;
}
static void ivFechaSerie() {
    ivPara(); ivSerie = -1; ivGrupos.clear(); ivGrupo = 0; ivRemonta(false);
    ivGrupo = iclamp(ivVoltaGrupo, 0, imax(0, (int)ivGrupos.size() - 1)); ivMontaCanais();
    ivCanal = iclamp(ivVoltaCanal, 0, imax(0, (int)ivVis.size() - 1)); ivZona = 1;
}
static bool iptvPegaTudo() { return tab == TAB_IPTV && (ivDentro || ivJanListas || ivTeclado); }   // modo TV: L1/R1 passam pelas seções (ivSecaoPasso)
static void iptvPress(int b) {
    ivEmDia();
    if (ivTeclado) { ivTecladoPress(b); return; }
    if (ivJanListas) { ivListasPress(b); return; }
    if (!ivDentro) {   // na aba TV, fora do modo TV: X entra (ou, sem lista, abre as listas); L1/R1 trocam de aba
        if (b == LB_OPTIONS || (b == LB_CROSS && lume_iptv_canais().empty())) { ivJanListas = true; ivListaSel = (int)(b == LB_CROSS ? lume_iptv_listas().size() : 0); ivConfirma = -1; }
        else if (b == LB_CROSS) { ivDentro = true; ivParadoMs = 0; ivCheia = false; }
        return;
    }
    if (ivCheia && ivSecao != IVS_VIVO) { ivFilmePress(b); dirty = true; return; }
    if (ivCheia) {
        if (b == LB_CIRCLE) { ivCheia = false; ivFaixaMs = 0; IvCols k = ivCols(); ivVideoTam(k.vw, k.vh); }
        else if (b == LB_UP) ivTrocaCheia(-1);
        else if (b == LB_DOWN) ivTrocaCheia(1);
        else if (b == LB_CROSS && ivFalhou()) { if (const LumeCanal* c = ivCanalFoco()) ivToca(*c); ivFaixaMs = 4500; }
        else if (b == LB_TRIANGLE) { if (const LumeCanal* c = ivCanalFoco()) { lume_iptv_favorito_troca(c->url); toast(lume_iptv_favorito(c->url) ? "Guardado nos favoritos" : "Tirado dos favoritos"); } ivFaixaMs = 4500; }
        else ivFaixaMs = ivFaixaMs > 0 && b == LB_CROSS ? 0 : 4500;
        dirty = true; return;
    }
    if (b == LB_OPTIONS) { ivJanListas = true; ivListaSel = lume_iptv_listas().empty() ? 0 : ivListaSel; ivConfirma = -1; return; }
    if (b == LB_L1 || b == LB_R1) { ivSecaoPasso(b == LB_R1 ? 1 : -1); return; }
    if (lume_iptv_canais().empty()) { if (b == LB_CROSS) { ivJanListas = true; ivListaSel = (int)lume_iptv_listas().size(); } else if (b == LB_CIRCLE) ivSairTv(); return; }
    if (ivSecao == IVS_INICIO && b == LB_CIRCLE) { ivSairTv(); return; }
    if (ivSecao == IVS_INICIO) {
        if (b == LB_LEFT && ivInicioSel > 0) ivInicioSel--; else if (b == LB_RIGHT && ivInicioSel < 3) ivInicioSel++;
        else if (b == LB_CROSS) ivEntra(ivInicioSel);
        return;
    }
    bool temporadas = ivSecao == IVS_SERIES && ivSerie >= 0;
    if (b == LB_SQUARE) { if (!temporadas) ivAbreTeclado(false); return; }
    int ng = (int)ivGrupos.size(), nc = (int)ivVis.size();
    if (ivZona == 0) {
        int g = ivGrupo;
        if (b == LB_UP && ivGrupo > 0) ivGrupo--; else if (b == LB_DOWN && ivGrupo < ng - 1) ivGrupo++;
        else if (b == LB_L2) ivGrupo = imax(0, ivGrupo - 8); else if (b == LB_R2) ivGrupo = imin(ng - 1, ivGrupo + 8);
        else if ((b == LB_RIGHT || b == LB_CROSS) && nc) { ivZona = 1; ivParadoMs = 0; }
        else if (b == LB_CIRCLE && temporadas) ivFechaSerie();
        else if (b == LB_CIRCLE && ivTemInicio()) { ivPara(); ivSecao = IVS_INICIO; if (ivBusca[0]) { ivBusca[0] = 0; ivTexto[0] = 0; } ivRemonta(false); }
        else if (b == LB_CIRCLE) { ivSairTv(); return; }
        if (g != ivGrupo) { ivMontaCanais(); ivCanal = 0; ivTopoC = 0; }
        return;
    }
    int c = ivCanal;
    if (b == LB_UP && ivCanal > 0) ivCanal--; else if (b == LB_DOWN && ivCanal < nc - 1) ivCanal++;
    else if (b == LB_L2) ivCanal = imax(0, ivCanal - 8); else if (b == LB_R2) ivCanal = imin(nc - 1, ivCanal + 8);
    else if (b == LB_LEFT || b == LB_CIRCLE) ivZona = 0;
    else if (b == LB_CROSS && ivNasSeries()) ivAbreSerie();
    else if (b == LB_CROSS) ivAbreCheia();
    else if (b == LB_TRIANGLE) { if (const LumeCanal* k = ivCanalFoco()) { lume_iptv_favorito_troca(k->url); toast(lume_iptv_favorito(k->url) ? "Guardado nos favoritos" : "Tirado dos favoritos"); } }
    if (c != ivCanal) ivParadoMs = 0;
}
#else
static const bool ivDentro = false;   // PS4: sem aba TV
#endif
