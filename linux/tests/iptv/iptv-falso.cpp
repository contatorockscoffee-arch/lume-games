// TV ao vivo de mentira para o teste das telas (ps4/tests/telas/telas.cpp): canais, listas e logos inventados, e um
// "vídeo" desenhado na hora. Faz o papel de linux/app/compat/lume_iptv.cpp, sem rede e sem ffmpeg.
#include "../../app/compat/lume_iptv.h"
#include "../../app/compat/lume_m3u.cpp"   // o tipo de cada item (filme, episódio) vem do leitor de verdade
#include <stdio.h>
#include <string.h>
#include <unordered_set>

static std::vector<LumeCanal> fCanais; static std::vector<LumeIptvLista> fListas; static std::vector<std::string> fVistos;
static std::unordered_set<std::string> fFavs; static uint32_t fVer = 1, fQuadroVer = 0; static int fEstado = LUME_IPTV_PARADO, fW = 0, fH = 0;
static std::string fTocando; static int fTocou = 0, fVazio = 0, fMisto = 0; static std::vector<uint32_t> fLogo[5];

static void iptvFalsoMonta() {
    static const char* const G[5] = {"Notícias", "Esportes", "Filmes e Séries com um Nome de Grupo Bem Comprido Mesmo", "Infantil", "Música"};
    fCanais.clear(); fListas.clear();
    if (fVazio) { fVer++; return; }
    for (int i = 0; i < 64; i++) {
        LumeCanal c; char b[200];
        snprintf(b, sizeof b, i == 5 ? "Canal Teste %d com um Nome Muito Comprido que Não Cabe na Linha da Lista" : "Canal Teste %d", i + 1); c.nome = b;
        c.grupo = G[i % 5]; snprintf(b, sizeof b, "http://example.com/canal%d.m3u8", i + 1); c.url = b;
        if (i % 3 != 2) { snprintf(b, sizeof b, "http://example.com/logo%d.png", i % 4); c.logo = b; }
        fCanais.push_back(c);
    }
    if (fMisto) {   // filmes e séries inventados, como numa lista de servidor Xtream (o tipo vem do caminho do endereço)
        static const char* const FG[2] = {"Ação Teste", "Comédia Teste"};
        for (int i = 0; i < 6; i++) {
            LumeCanal c; char b[200]; snprintf(b, sizeof b, i == 1 ? "Filme Teste %d: Um Título Bem Comprido que Não Cabe" : "Filme Teste %d", i + 1); c.nome = b; c.grupo = FG[i % 2];
            snprintf(b, sizeof b, "http://example.com:8080/movie/usuario/senha/%d.mp4", 200 + i); c.url = b;
            if (i != 3) { snprintf(b, sizeof b, "http://example.com/capa%d.png", 4); c.logo = b; }
            c.tipo = lume_m3u_tipo(c.url, c.nome); fCanais.push_back(c);
        }
        static const char* const EP[7] = {"Série Teste A S01 E01", "Série Teste A S01 E02", "Série Teste A S01 E03", "Série Teste A S02 E01", "Série Teste A S02 E02", "Série Teste B S01 E01", "Série Teste B S01 E02"};
        for (int i = 0; i < 7; i++) {
            LumeCanal c; char b[200]; c.nome = EP[i]; c.grupo = i < 5 ? "Séries Teste" : "Desenhos Teste";
            snprintf(b, sizeof b, "http://example.com:8080/series/usuario/senha/%d.mp4", 300 + i); c.url = b;
            if (i != 0) { snprintf(b, sizeof b, "http://example.com/capa%d.png", 4); c.logo = b; }
            c.tipo = lume_m3u_tipo(c.url, c.nome); lume_m3u_episodio(c.nome, c.serie, c.temporada, c.episodio); fCanais.push_back(c);
        }
        std::swap(fCanais[3], fCanais[fCanais.size() - 4]);   // um episódio fora de ordem na lista: a tela ordena
    }
    LumeIptvLista a; a.endereco = "http://example.com/lista.m3u"; a.nome = "example.com"; a.canais = 60; fListas.push_back(a);
    LumeIptvLista b; b.endereco = "http://example.net/outra.m3u8"; b.nome = "example.net"; b.erro = 1; b.aviso = "Sem conexão com o servidor da lista. Usando a última cópia."; fListas.push_back(b);
    LumeIptvLista d; d.endereco = "https://example.org/da-conta.m3u"; d.nome = "Lista da Sala (conta)"; d.contaId = "conta-teste-1"; d.canais = 12; fListas.push_back(d);
    LumeIptvLista c; c.endereco = "/mnt/usb0/canais-teste.m3u"; c.nome = "canais-teste.m3u"; c.arquivo = 1; c.canais = 4; fListas.push_back(c);
    fFavs.insert("http://example.com/canal2.m3u8"); fVistos = {"http://example.com/canal3.m3u8", "http://example.com/canal1.m3u8"}; fVer++;
}
static void iptvFalsoVazio(int v) { fVazio = v; iptvFalsoMonta(); }
static void iptvFalsoMisto(int v) { fMisto = v; iptvFalsoMonta(); }
static void iptvFalsoFim(void) { if (fEstado == LUME_IPTV_TOCANDO) fEstado = LUME_IPTV_FIM; }   // o filme ou o episódio chegou ao fim

void lume_iptv_iniciar(void) {}
void lume_iptv_passo(int) {}
uint32_t lume_iptv_versao(void) { if (fCanais.empty() && !fVazio) iptvFalsoMonta(); return fVer; }
const std::vector<LumeIptvLista>& lume_iptv_listas(void) { return fListas; }
const std::vector<LumeCanal>& lume_iptv_canais(void) { return fCanais; }
int lume_iptv_adicionar(const char* e) { if (strncmp(e, "http", 4)) return 0; LumeIptvLista l; l.endereco = e; l.nome = "example.org"; l.baixando = 1; fListas.insert(fListas.begin(), l); fVer++; return 1; }
const char* lume_iptv_motivo(void) { return "O endereço começa com http:// ou https://"; }
static int fVinculado = 1; static void iptvFalsoVinculado(int v) { fVinculado = v; }
int lume_iptv_vinculado(void) { return fVinculado; }
int lume_iptv_remover(int i) { if (i < 0 || i >= (int)fListas.size() || !fListas[i].contaId.empty()) return 0; fListas.erase(fListas.begin() + i); fVer++; return 1; }
void lume_iptv_atualizar(void) {}
int lume_iptv_baixando(void) { return 0; }
int lume_iptv_favorito(const std::string& u) { return fFavs.count(u) ? 1 : 0; }
void lume_iptv_favorito_troca(const std::string& u) { if (!fFavs.erase(u)) fFavs.insert(u); fVer++; }
const std::vector<std::string>& lume_iptv_vistos(void) { return fVistos; }
void lume_iptv_visto(const std::string& u) { fVistos.insert(fVistos.begin(), u); fVer++; }
const uint32_t* lume_iptv_logo(const std::string& url, int* w, int* h) {
    int k = url.empty() ? 0 : url[url.size() - 5] - '0'; if (k < 0 || k > 4) return nullptr;
    int W = k == 4 ? 106 : 96, H = k == 1 ? 40 : k == 2 ? 96 : k == 4 ? 160 : 60;   // logos deitadas e quadradas; 4: capa em pé
    if (fLogo[k].empty()) {
        fLogo[k].resize((size_t)W * H);
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
            bool letra = (x / 12 + y / 12) % 3 == 0, borda = x < 4 || y < 4 || x >= W - 4 || y >= H - 4;
            fLogo[k][(size_t)y * W + x] = k == 3 && !borda && !letra ? 0 : 0xFF000000u | (letra ? 0xFFFFFF : (0x3366FF + k * 0x4A2210) & 0xFFFFFF);
        }
    }
    *w = W; *h = H; return fLogo[k].data();
}
uint32_t lume_iptv_logos_versao(void) { return 1; }
static int fPausado = 0, fVolume = 100; static double fPulos = 0;   // o que a tela pediu ao tocador (filme e episódio)
void lume_iptv_pausa(int p) { fPausado = p ? 1 : 0; }
int lume_iptv_pausado(void) { return fPausado; }
void lume_iptv_pular(double s) { fPulos += s; fPausado = 0; }
int lume_iptv_tempo(double* pos, double* dur) { if (fTocando.empty()) return 0; *pos = 754 + fPulos; *dur = fTocando.find("/movie/") != std::string::npos ? 6300 : 2580; return 1; }
void lume_iptv_volume(int v) { fVolume = v < 0 ? 0 : v > 100 ? 100 : v; }
int lume_iptv_volume_atual(void) { return fVolume; }
void lume_iptv_tocar(const LumeCanal& c) { fPausado = 0; fTocando = c.url; fEstado = c.url.find("canal7.") != std::string::npos ? LUME_IPTV_ERRO : LUME_IPTV_TOCANDO; fQuadroVer++; fTocou++; }
void lume_iptv_parar(void) { fTocando.clear(); fEstado = LUME_IPTV_PARADO; fPausado = 0; }
void lume_iptv_saida(int w, int h) { fW = w; fH = h; fQuadroVer++; }
int lume_iptv_quadro(uint32_t* px, int w, int h, uint32_t* versao) {
    if (fEstado != LUME_IPTV_TOCANDO || w != fW || h != fH || *versao == fQuadroVer) return 0;
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {   // céu, sol e chão: uma "imagem" de TV
        bool sol = (x - w * 3 / 4) * (x - w * 3 / 4) + (y - h / 3) * (y - h / 3) < (h / 8) * (h / 8);
        px[(size_t)y * w + x] = 0xFF000000u | (sol ? 0xFFD24A : y > h * 2 / 3 ? (0x2E7D32 + ((x / 40 + y / 40) & 1) * 0x0A1408) : (((40 + y * 120 / h) << 16) | ((90 + y * 100 / h) << 8) | 200));
    }
    *versao = fQuadroVer; return 1;
}
int lume_iptv_estado(char* a, int n) { if (a && n) snprintf(a, n, "%s", fEstado == LUME_IPTV_ERRO ? "O canal recusou a conexão. A lista pode ter vencido ou o canal pede outro acesso." : ""); return fEstado; }
