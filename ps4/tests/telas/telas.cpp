// Todas as telas do Lume com dados inventados: confere cada uma nos pontos desenhados, mede o tempo e, se pedir, grava as fotos.
// Uso: telas LARGURA IMAGENS fotos PASTA | confere | tempo        (IMAGENS: saída de imagens.py abre). Ver telas.sh.
#include "../../SDL2/lume_core.cpp"
#ifdef LUME_LINUX
#include "../../../linux/tests/iptv/iptv-falso.cpp"   // TV ao vivo com canais inventados
#endif
#include <algorithm>
#include <chrono>
#include <functional>
#include <stdarg.h>
#include <string.h>
#include <string>
#include <vector>
void* lume_alloc(size_t n) { return malloc(n ? n : 1); }
void lume_free(void* p) { free(p); }

enum { FOTOS, CONFERE, TEMPO };
static std::string IMG, PASTA, telaNome; static int modo = 0, falhas = 0, nTelas = 0, temaT = 0;
static void falha(const char* f, ...) {
    va_list a; char b[700]; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a);
    if (falhas < 80) printf("FALHA %s%s: %s\n", telaNome.c_str(), temaT == 1 ? " (claro)" : "", b);
    falhas++;
}
static double agora() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
static bool le(const std::string& n, int& w, int& h, std::vector<uint8_t>& d) {
    FILE* f = fopen((IMG + "/" + n + ".bin").c_str(), "rb"); if (!f) return false;
    int c[2]; bool ok = fread(c, 4, 2, f) == 2; w = c[0]; h = c[1]; d.resize((size_t)w * h * 4); ok = ok && fread(d.data(), 1, d.size(), f) == d.size(); fclose(f); return ok;
}

// ---------------------------------------------------------------- dados inventados
static const char* const PASTAS[14] = {"snes", "megadrive", "nes", "psx", "fbneo", "gba", "gb", "mastersystem", "atari2600", "pcengine", "gamegear", "atari5200", "o2em", "inexistente"};
static const char* const NOMES[14] = {"Super Teste", "Mega Teste", "Teste 8 bits", "Estação Teste", "Fliperama Teste", "Portátil Avançado", "Portátil", "Mestre Teste", "Teste 2600", "Motor Teste",
    "Portátil Colorido com Nome Comprido", "Teste 5200", "Odisseia Teste", "Sem foto"};
static const char* const TIT[24] = {"Aventura na Ilha", "Corrida Maluca", "Defensores do Espaço", "Estrela Perdida", "Futebol de Rua", "Guerreiros da Lua", "Herói de Lata", "Invasores", "Jornada ao Norte", "Labirinto", "Missão Relâmpago", "Ninja Azul",
    "Operação Trovão: a Última Batalha pelo Reino Esquecido das Montanhas Geladas e dos Vales sem Fim (Edição Completa)", "Pescaria", "Quebra-cabeça", "Robô Çelso, Ágil & Útil", "Sombras", "Torre", "Último Trem", "Viagem", "Xadrez", "Zebra Veloz", "3 Amigos", "100 Metros"};
static void capaDe(int i, std::vector<uint8_t>& p, int W, int H) {
    p.resize((size_t)W * H * 4); unsigned s = (i * 2654435761u) >> 7; int r = 50 + s % 190, g = 40 + (s >> 8) % 170, b = 50 + (s >> 16) % 190, cx = W / 2 + (int)(s % 60) - 30, cy = H / 3 + (int)((s >> 5) % 60), R = 40 + (s >> 3) % 50;
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
        uint8_t* q = &p[((size_t)y * W + x) * 4]; float k = 1.15f - y * .8f / H; bool c = (x - cx) * (x - cx) + (y - cy) * (y - cy) < R * R, m = y > H * 6 / 10 + (int)((x * 7 + s) % 97 + (x * 3) % 41) / 3;
        int v[3] = {c ? 250 : m ? b / 2 : r, c ? 230 : m ? r / 3 : g, c ? 180 : m ? g / 2 : b}; for (int n = 0; n < 3; n++) q[n] = (uint8_t)imin(255, (int)(v[n] * k)); q[3] = 255;
    }
}
// Entrega as capas que a tela pede; uma em cada nove fica sem, e uma em cada onze é um ícone quadrado.
static void capas() {
    int ix[240]; std::vector<uint8_t> p;
    for (int volta = 0; volta < 2; volta++) {
        int n = lume_cover_prefetch_indices(ix, 100); n += lume_queue_cover_indices(ix + n, 100); if (modal && modalRep >= 0 && !games[modalRep].hasCover) ix[n++] = modalRep;
        for (int k = 0; k < n; k++) { int s = slen(games[ix[k]].title) * 31 + ix[k]; if (s % 9 == 8) continue; int h = s % 11 == 5 ? 240 : 320; capaDe(s, p, 240, h); lume_set_cover(ix[k], p.data(), 240, h); }
    }
}
static int pedidos[16][2], nPed = 0; static bool semApp = false;
static void app() {        // o app de mentira: lê os jogos do console pedido
    int g, a; if (semApp) return; nPed = 0;
    while ((a = lume_take_action(&g))) {
        if (nPed < 16) { pedidos[nPed][0] = a; pedidos[nPed++][1] = g; }
        if (a != LUME_ACT_CONSOLE_OPEN) continue;
        lume_remove_roms();
        for (int s = 0; s < nSys; s++) if (g == LUME_SYS_MAX || g == s) for (int i = 0; i < sysTotal[s]; i++) {
            char t[260], p[80], c[80]; snprintf(t, sizeof t, i < 24 ? "%s" : "%s %d", TIT[(i * 7 + s * 5) % 24], i); snprintf(p, sizeof p, "/x/%s/%d.t", PASTAS[s], i); snprintf(c, sizeof c, "https://example.com/%d-%d.png", s, i);
            lume_add_rom(s, t, p, 90 + i * 37, c, "Ação", "Estúdio Teste", 1985 + i % 12, "1-2 jogadores", "");
        }
        lume_console_loaded(g);
    }
}
static void espera(int ms) { while (ms > 0) { lume_tick(50); app(); ms -= 50; } }
static void assenta() { espera(1500); capas(); for (int i = 0; i < 50; i++) { lume_tick(50); app(); lume_render(); if (i == 30) capas(); } }
static void ap(int b, int n = 1) { int antes = nPed; while (n--) { espera(100); lume_button(b, 1); lume_button(b, 0); app(); } (void)antes; }
// R1 até a aba. A pergunta do modo emulador (PS4) aparece ao passar por Emuladores: entra só se for o destino.
static void vai(int t) { for (int i = 0; i < 24 && tab != t; i++) { ap(LB_R1); if (emuPergunta) ap(emuSaindo || t == TAB_LIB ? LB_CROSS : LB_CIRCLE); } if (tab != t) falha("a aba %s não é alcançada com R1", TAB_NAME[t]); }

#ifdef LUME_LINUX
static const char* FONTS = "fonts";
#else
static const char* FONTS = "fonts-ps4";   // o PS4 usa as letras menores (main.cpp)
#endif
static void monta(int W) {
    lume_init(W, 1080); int w, h; std::vector<uint8_t> d;
    for (int i = 0; i < LF_COUNT; i++) {
        std::string n = lume_font_name(i), m; FILE* f = fopen((IMG + "/" + FONTS + "-" + n + ".fnt").c_str(), "rb"); if (!f || !le(std::string(FONTS) + "-" + n, w, h, d)) { printf("sem a letra %s\n", n.c_str()); exit(2); }
        char b[4096]; size_t k; while ((k = fread(b, 1, sizeof b, f)) > 0) m.append(b, k); fclose(f); lume_add_font(i, d.data(), w, h, m.data(), (int)m.size());
    }
    const char* AV[16] = {"controle", "arcade", "estrela", "robo", "gato", "raposa", "fantasma", "alien", "foguete", "planeta", "lua", "raio", "coroa", "polvo", "panda", "cacto"};
    for (int i = 0; i < 16; i++) if (le(std::string("images-avatar-") + AV[i], w, h, d)) lume_set_avatar_art(i, d.data(), w, h); else falha("sem o avatar %s", AV[i]);
    if (le("images-nome-lume", w, h, d)) lume_set_wordmark(d.data(), w, h); else falha("sem nome-lume.png");
    for (int s = 0; s < 14; s++) {
        lume_register_system(s, NOMES[s], "", s == 13 ? "SEM" : "TST", 0x3366ff + s * 0x0a1500, "Núcleo Teste", PASTAS[s]); lume_system_info(s, "Fabricante Inventado, 1990");
        if (le(std::string("consoles-") + PASTAS[s], w, h, d)) lume_set_system_art(s, d.data(), w, h);
    }
    std::string j = "{\"DATA\":{", q = j, z = j; char b[700];
    for (int i = 0; i < 600; i++) { snprintf(b, sizeof b, "%s\"https://example.com/%d.t\":{\"name\":\"%s %d\",\"console\":\"%s\",\"size\":%d}", i ? "," : "", i, TIT[i % 24], i, PASTAS[i % 6], 100000 + i * 9000); j += b; }
    for (int i = 0; i < 4; i++) { snprintf(b, sizeof b, ",\"https://example.com/d%d.t\":{\"name\":\"Aaa Jogo em Vários Discos (%s) (Disc %d)\",\"console\":\"snes\",\"size\":%d}", i, i & 1 ? "USA" : "Europe", i / 2 + 1, 700000000 + i); j += b; }
    for (int i = 0; i < 200; i++) {
        snprintf(b, sizeof b, "%s\"https://example.com/p%d.pkg\":{\"title_id\":\"CUSA9%04d\",\"name\":\"%s %d\",\"region\":\"USA\",\"version\":\"1.0%d\",\"release\":\"08-01-20%02d\",\"cover_url\":\"https://example.com/p%d.png\",\"size\":%lld}",
            i ? "," : "", i, i / 2, TIT[(i / 2) % 24], i / 2, i % 9, 14 + i % 9, i, 900000000ll + i * 300000000ll); q += b;
    }
    for (int i = 0; i < 30; i++) { snprintf(b, sizeof b, "%s\"https://example.com/h%d.pkg\":{\"title_id\":\"LUME9%04d\",\"name\":\"Programa %s\",\"version\":\"1.0\",\"size\":9000000}", i ? "," : "", i, i, TIT[i % 24]); z += b; }
    j += "}}"; q += "}}"; z += "}}"; lume_begin_catalog();
#ifndef LUME_LINUX
    lume_add_feed(q.c_str(), (int)q.size(), LUME_FEED_PS4); lume_add_feed(z.c_str(), (int)z.size(), LUME_FEED_HOMEBREW);
#endif
    lume_add_feed(j.c_str(), (int)j.size(), LUME_FEED_ROMS); lume_end_catalog();
    lume_sync_state(0, 0, 0, 0, ""); lume_cloud_info("Jogador Teste", "Em dia"); lume_update_info("Atualizado"); lume_lists_info("Adicionar um link"); lume_profile_info(1, "Jogador Teste", 4); lume_set_clock(21 * 60 + 34);
#ifdef LUME_LINUX
    lume_bartop_version("9.9.9"); lume_wifi_ui_linha("Casa Inventada");
#endif
}
static void contagem(int cada) { for (int s = 0; s < nSys; s++) lume_set_system_count(s, s == 13 || !cada ? 0 : imax(1, cada * (14 - s) / 14)); lume_remove_roms(); lume_library_updated(); app(); }

// ---------------------------------------------------------------- conferência de uma tela pronta
static int difCor(u32 a, u32 b) { int d = 0; for (int k = 0; k < 24; k += 8) d += iabs((int)((a >> k) & 255) - (int)((b >> k) & 255)); return d; }
struct Caixa { int x0, y0, x1, y1; };
// Tinta: o que difere do fundo do botão. Falso se não há nada desenhado.
static bool tinta(int x0, int y0, int x1, int y1, u32 fundo, Caixa& t) {
    t = Caixa{1 << 20, 1 << 20, -1, -1};
    for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) if (difCor(FB[y * SW + x], fundo) > 36) { t.x0 = imin(t.x0, x); t.x1 = imax(t.x1, x); t.y0 = imin(t.y0, y); t.y1 = imax(t.y1, y); }
    return t.x1 >= 0;
}
struct Vis { int x0, y0, x1, y1; bool tem() const { return x1 > x0 && y1 > y0; } };       // só a parte que aparece (a rolagem esconde o resto)
static Vis visivel(const Marca& m) { return Vis{imax(m.x, m.c0x), imax(m.y, m.c0y), imin(m.x + m.w, m.c1x), imin(m.y + m.h, m.c1y)}; }
static bool dentro(const Marca& t, const Marca& c) { Vis a = visivel(t), b = visivel(c); int cx = (a.x0 + a.x1) / 2, cy = (a.y0 + a.y1) / 2; return a.tem() && b.tem() && cx >= b.x0 && cx < b.x1 && cy >= b.y0 && cy < b.y1; }
static void confereTexto(int i) {
    const Marca& m = marcas[i]; Vis v = visivel(m); if (!v.tem()) return; bool rola = m.c0y > 0 || m.c1y < SH;
    if (m.x < 24 || m.x + m.w > SW - 24) falha("texto fora da área segura: \"%s\" (%d a %d)", m.t, m.x, m.x + m.w);
    if (!rola && (m.y < 24 || m.y + m.h > SH - 24)) falha("texto fora da altura: \"%s\" (%d a %d)", m.t, m.y, m.y + m.h);
    for (int k = i + 1; k < nMarca; k++) {
        const Marca& o = marcas[k]; if (o.tipo != 0 || o.camada != m.camada) continue; Vis q = visivel(o);
        if (imin(v.x1, q.x1) - imax(v.x0, q.x0) > 2 && imin(v.y1, q.y1) - imax(v.y0, q.y0) > 4) falha("textos um em cima do outro: \"%s\" e \"%s\"", m.t, o.t);
    }
    for (int k = 0; k < nMarca; k++) {
        const Marca& c = marcas[k]; if (c.tipo == 0 || c.camada != m.camada || !dentro(m, c)) continue;
        if (m.x < c.x + 3 || m.x + m.w > c.x + c.w - 3) falha("texto passa do botão \"%s\": \"%s\" (%d a %d, botão %d a %d)", c.t, m.t, m.x, m.x + m.w, c.x, c.x + c.w);
    }
}
// tipo 1: botão, com o conteúdo no centro. tipo 2: linha ou cartão, só não pode sair do lugar nem encostar em outro.
static void confereBotao(int i) {
    const Marca& m = marcas[i]; if (visivel(m).x1 - visivel(m).x0 < m.w || visivel(m).y1 - visivel(m).y0 < m.h) return;      // entrando ou saindo pela rolagem
    if (m.x < 20 || m.x + m.w > SW - 20) falha("botão fora da área segura: \"%s\" (%d a %d)", m.t, m.x, m.x + m.w);
    if (m.y < 20 || m.y + m.h > SH - 20) falha("botão fora da altura: \"%s\" (%d)", m.t, m.y + m.h);
    for (int k = i + 1; k < nMarca; k++) {
        const Marca& o = marcas[k]; if (o.tipo != m.tipo || o.camada != m.camada) continue; Vis a = visivel(m), b = visivel(o);
        if (imin(a.x1, b.x1) > imax(a.x0, b.x0) && imin(a.y1, b.y1) > imax(a.y0, b.y0) && !(m.x >= o.x && m.x + m.w <= o.x + o.w) && !(o.x >= m.x && o.x + o.w <= m.x + m.w)) falha("botões um em cima do outro: \"%s\" e \"%s\"", m.t, o.t);
    }
    if (m.tipo != 1 || m.camada != camadaT) return;
    // medido nos pontos desenhados (sem os símbolos do fundo): a folga da esquerda igual à da direita, a de cima igual à de baixo
    int bx = m.h >= 48 ? imin(14, m.h / 4) : m.h / 4, by = m.h >= 48 ? 8 : 4, x0 = m.x + bx, x1 = m.x + m.w - bx; Caixa t; u32 f = FB[(m.y + m.h / 2) * SW + x0];
    if (!tinta(x0, m.y + by, x1, m.y + m.h - by, f, t)) { falha("botão sem conteúdo: \"%s\"", m.t); return; }
    int esq = t.x0 - m.x, dir = m.x + m.w - 1 - t.x1; if (iabs(esq - dir) > 2) falha("\"%s\" fora do centro: %d à esquerda, %d à direita", m.t, esq, dir);
    int n = 0, p = -1, u = -1; for (int k = 0; k < nMarca; k++) if (marcas[k].tipo == 0 && marcas[k].camada == m.camada && dentro(marcas[k], m)) { if (!n++) p = k; u = k; }
    if (!n) return;
    const Marca& q = marcas[p]; char l = q.t[0]; const Glyph* g = glyphOf(fonts[q.fonte], (u8)l);
    if (marcas[u].y > q.y + 4) { int ci = q.y - m.y, ba = m.y + m.h - marcas[u].y - marcas[u].h; if (iabs(ci - ba) > 4) falha("\"%s\" fora do meio na altura: %d em cima, %d embaixo", m.t, ci, ba); return; }     // várias linhas
    if (!((l >= 'A' && l <= 'Z' && l != 'Q' && l != 'J') || (l >= '0' && l <= '9')) || !g || q.t[1] == 'j') return;     // o rabo do j entra embaixo da letra anterior
    if (tinta(q.x, m.y + by, imin(q.x + (g->adv >> 6), x1), m.y + m.h - by, f, t)) { int ci = t.y0 - m.y, ba = m.y + m.h - 1 - t.y1; if (iabs(ci - ba) > 2) falha("\"%s\" fora do meio na altura: %d em cima, %d embaixo", q.t, ci, ba); }
}
static void confere() {
    for (int i = 0; i < nFaltou; i++) falha("letra sem desenho: U+%04X", faltou[i]);
    nFaltou = 0; if (nMarca >= 4000 || nCmd >= MAXCMD) falha("tela com desenho demais");
    for (int i = 0; i < nMarca; i++) if (marcas[i].w > 0) { if (marcas[i].tipo == 0) confereTexto(i); else confereBotao(i); }
}
static void guarda() {
    if (modo != FOTOS) return;
    std::string v((size_t)SW * SH * 3, 0); for (int i = 0; i < SW * SH; i++) { v[i * 3] = (char)(FB[i] >> 16); v[i * 3 + 1] = (char)(FB[i] >> 8); v[i * 3 + 2] = (char)FB[i]; }
    FILE* f = fopen((PASTA + "/" + telaNome + (temaT == 1 ? "-claro" : "") + ".ppm").c_str(), "wb"); if (!f) { printf("sem a pasta %s\n", PASTA.c_str()); exit(2); }
    fprintf(f, "P6\n%d %d\n255\n", SW, SH); fwrite(v.data(), 1, v.size(), f); fclose(f);
}
static bool escrito(const char* t) { if (modo != CONFERE) return true; for (int i = 0; i < nMarca; i++) if (marcas[i].tipo == 0 && !strcmp(marcas[i].t, t)) return true; return false; }
static bool escritoParte(const char* t) { if (modo != CONFERE) return true; for (int i = 0; i < nMarca; i++) if (marcas[i].tipo == 0 && strstr(marcas[i].t, t)) return true; return false; }
static void tela(const char* nome, bool quieta = true) {
    telaNome = nome; nTelas++; if (quieta) assenta();
    nFaltou = 0; tudoSujo = true; lume_render(); guarda(); if (modo != CONFERE) return;
    std::vector<u32> um(FB, FB + SW * SH); int fa = settingVal("fundo"); if (subidaMs < 900) return;
    lume_setting_set("fundo", 0); tudoSujo = true; lume_render(); confere(); lume_setting_set("fundo", fa); if (!quieta) return;
    tudoSujo = true; lume_render(); if (memcmp(um.data(), FB, um.size() * 4)) falha("a mesma tela desenhada duas vezes saiu diferente");
}

// ---------------------------------------------------------------- todas as telas
static std::vector<u32> jogoTela() {
    std::vector<u32> v((size_t)SW * SH);
    for (int y = 0; y < SH; y++) for (int x = 0; x < SW; x++) {
        int gx = (x - (SW - 1440) / 2), gy = y / 5; bool fora = gx < 0 || gx >= 1440; gx /= 5;
        v[(size_t)y * SW + x] = fora ? 0xFF000000u : gy > 170 ? (((gx / 16 + gy / 16) & 1) ? 0xFF9C5A28u : 0xFF7A431Cu) : gy > 120 && (gx / 24) % 5 == 2 ? 0xFF2E9E4Bu : 0xFF000000u | ((90 + gy / 3) << 16) | ((150 + gy / 3) << 8) | 235;
    }
    return v;
}
static void telasDoJogo() {
    auto v = jogoTela(); std::vector<uint8_t> cp; capaDe(77, cp, 120, 160); std::vector<u32> c(120 * 160), pv(320 * 240);
    for (int i = 0; i < 120 * 160; i++) c[i] = 0xFF000000u | (cp[i * 4] << 16) | (cp[i * 4 + 1] << 8) | cp[i * 4 + 2];
    for (int y = 0; y < 240; y++) for (int x = 0; x < 320; x++) pv[y * 320 + x] = v[(size_t)(y * 4 + 60) * SW + (SW - 1280) / 2 + x * 4];
    LumeMenuItem it[14] = {{"Continuar", "", LMI_CONTINUAR, 0, 0}, {"Salvar estado", "", LMI_SALVAR, 0, 0}, {"Carregar estado", "", LMI_CARREGAR, 0, 0}, {"Trocar disco", "1 de 2", LMI_DISCO, 0, 0}, {"Jogadores", "Até 4 jogadores", LMI_JOGADORES, 1, 0},
        {"Botões do controle", "", LMI_BOTOES, 0, 0}, {"Suavização", "Nítida suave", LMI_TELA, 1, 0}, {"Tamanho", "Proporção original", LMI_TAMANHO, 1, 0}, {"TV antiga", "Desligado", LMI_TV, 1, 0}, {"Contador na tela", "FPS e temperatura", LMI_CONTADOR, 1, 0},
        {"Abertura do console", "Ligada (falta a BIOS)", LMI_ABERTURA, 1, 0}, {"Opções do emulador", "", LMI_OPCOES, 0, 0}, {"Reiniciar o jogo", "", LMI_REINICIAR, 0, 1}, {"Sair do jogo", "", LMI_SAIR, 0, 1}};
    LumeMenu m; memset(&m, 0, sizeof m); m.titulo = "Aventura na Ilha do Tesouro Esquecido"; m.sub = "Super Teste, parado"; m.itens = it; m.n = 14; m.entra = 1; m.fundo = v.data(); m.fundoId = 1;
    m.capa = c.data(); m.capaW = 120; m.capaH = 160; m.capaId = 1; m.rodape = "CPU 50 °C  •  APU 48 °C"; m.dicaBola = "Voltar ao jogo";
    auto mostra = [&](const char* n) { telaNome = n; nTelas++; if (!m.fundo) memcpy(FB, v.data(), v.size() * 4); lume_menu_begin(); lume_draw_game_menu(&m); guarda(); if (modo == CONFERE) confere(); };
    mostra("menu-jogo"); m.sel = 6; mostra("menu-jogo-meio"); m.sel = 13; mostra("menu-jogo-fim");
    m.pergunta = "Sair do jogo?"; m.perguntaTxt = "O que você não salvou dentro do jogo ou em Salvar estado se perde."; m.perguntaSim = "Sair"; m.perguntaSel = 1; mostra("menu-jogo-sair");
    m.fundo = 0; mostra("menu-jogo-sem-memoria-sair"); m.pergunta = 0; m.sel = 3; mostra("menu-jogo-sem-memoria"); m.fundo = v.data();
    LumeMenuItem es[9]; static char en[9][20]; for (int i = 0; i < 9; i++) { snprintf(en[i], 20, "Espaço %d", i + 1); es[i] = LumeMenuItem{en[i], i < 2 ? "08/12/2026 10:00" : "Vazio", -1, 0, 0}; }
    m.itens = es; m.n = 9; m.sel = 0; m.titulo = "Salvar estado"; m.sub = "Escolha o espaço"; m.rodape = "Salvar troca o que estiver no espaço."; m.dicaX = "Salvar"; m.dicaBola = "Voltar";
    m.previa = pv.data(); m.previaW = 320; m.previaH = 240; m.previaId = 5; m.previaTxt = "Espaço 1, 08/12/2026 10:00"; mostra("menu-jogo-estados"); m.previa = 0; m.sel = 1; m.previaTxt = "Espaço 2, 08/12/2026 10:00"; mostra("menu-jogo-estados-sem-imagem"); m.previaTxt = 0;
    LumeMenuItem op[40]; for (int i = 0; i < 40; i++) op[i] = LumeMenuItem{i % 3 ? "Internal resolution" : "Frameskip threshold for the very long option name", i % 5 ? "Ligado" : "Automático (recomendado para quase todos os jogos)", -1, 1, 0};
    m.itens = op; m.n = 40; m.linhas2 = 1; m.sel = 20; m.titulo = "Opções do emulador"; m.sub = "Núcleo Teste"; m.rodape = "Frameskip threshold for the very long option name"; m.dicaX = "Mudar"; mostra("menu-jogo-opcoes"); m.linhas2 = 0;
    telaNome = "jogo-contador-aviso"; nTelas++; memcpy(FB, v.data(), v.size() * 4); lume_draw_hud("60 FPS  •  TV 60  •  0 pulados", "CPU 50 °C  •  APU 48 °C"); if (modo == CONFERE) confere(); lume_draw_osd("Estado salvo no espaço 1"); if (modo == CONFERE) confere(); guarda();
    telaNome = "carregando"; nTelas++; lume_draw_loading("Aventura na Ilha", "Super Teste"); if (modo == CONFERE) confere(); guarda(); lume_draw_loading(TIT[12], "Abrindo pela rede. Pode demorar um pouco na primeira vez."); if (modo == CONFERE) confere();
    const int q[6] = {150, 450, 700, 900, 1300, 1400}; for (int i = 0; i < 6; i++) { telaNome = "abertura-" + std::to_string(i); lume_opening(q[i], i == 5 ? 120 : -1); guarda(); }
    for (int t = 0; t < 2; t++) {      // o nome aparece nos dois temas (era branco no tema claro)
        telaNome = "abertura"; lume_setting_set("tema", t); lume_opening(1300, -1); auto luz = [](u32 p) { return (int)((p >> 16 & 255) + (p >> 8 & 255) + (p & 255)) / 3; }; int f = luz(FB[(SH / 2 - 105) * SW + SW / 2 + 100]), n = 0;
        for (int y = SH / 2 - 60; y < SH / 2 + 110; y++) for (int x = SW / 2; x < SW / 2 + 330; x++) n += iabs(luz(FB[y * SW + x]) - f) > 120;
        if (n < 3000) falha("o nome não se destaca do fundo no tema %d (%d pontos)", t, n);
    }
    lume_setting_set("tema", 0);
    tudoSujo = true;
}
static void baixando() {   // um download em cada estado
    const int est[] = {LUME_DL_DOWNLOADING, LUME_DL_QUEUED, LUME_DL_PAUSED, LUME_DL_FAILED, LUME_DL_DONE, LUME_DL_INSTALLED, LUME_DL_INSTALLING, LUME_DL_DELETED, LUME_DL_QUEUED, LUME_DL_DONE};
    for (int i = 0, k = 0; i < nGames && k < 10; i += 1 + (k == 1) * 11) if (!games[i].rom && games[i].romDl == (LOJA_ROMS || k > 6)) {
        lume_dl_set(i, est[k], k == 0 ? .42f : k == 2 ? .7f : k == 6 ? .9f : k > 3 ? 1.f : 0.f, k ? 0 : 8.4f, k ? 0 : 3 * 3600 + 300, k == 4 || k == 5,
            k == 3 ? "A conexão caiu no meio do arquivo. Confira a internet e tente de novo (aviso inventado bem comprido para ver se cabe)" : k == 6 ? "Extraindo o arquivo 3 de 7" : ""); k++;
    }
}
static void telasComuns() {
    contagem(0); vai(TAB_JOGOS); tela("jogos-vazio"); vai(TAB_LIB); tela("emuladores-vazio"); lume_setting_set("emu_empty", 1); tela("emuladores-sem-jogos"); lume_setting_set("emu_empty", 0); vai(TAB_DOWNLOADS); tela("downloads-vazio");
    contagem(60); lume_system_warn(3, "Falta a BIOS");
    // Jogos
    vai(TAB_JOGOS); ap(LB_RIGHT, 4); tela("jogos-estante"); ap(LB_LEFT, 9); tela("jogos-estante-comeco"); ap(LB_RIGHT, 2); lume_button(LB_RIGHT, 1); lume_button(LB_RIGHT, 0); lume_tick(60); lume_tick(16); tela("jogos-estante-andando", false);
    for (int i = 0; i < nVis; i++) if (games[vis[i]].title == std::string(TIT[12])) { sel = i; break; } tela("jogos-estante-nome-comprido");
    lume_opening_end(); lume_tick(50); lume_tick(50); lume_tick(50); lume_tick(50); tela("abertura-capas-subindo", false); assenta(); ap(LB_TRIANGLE); tela("jogos-opcoes"); ap(LB_DOWN, 2); ap(LB_CROSS); ap(LB_UP); ap(LB_RIGHT); tela("jogos-fileira"); ap(LB_CROSS); tela("jogos-favoritos"); ap(LB_TRIANGLE); ap(LB_DOWN, 2); ap(LB_CROSS); tela("jogos-favoritos-vazio");
    if (zone == Z_GRID) ap(LB_UP); ap(LB_LEFT, 3); ap(LB_CROSS); ap(LB_UP); ap(LB_RIGHT, 30); tela("jogos-fileira-fim"); ap(LB_CROSS); tela("jogos-filtros"); ap(LB_CIRCLE, 2);
    lume_setting_set("vista", 1); tela("jogos-grade"); ap(LB_DOWN, 2); ap(LB_RIGHT, 2); tela("jogos-grade-rolada"); lume_setting_set("grid", 1); tela("jogos-grade-media"); lume_setting_set("grid", 2); tela("jogos-grade-grande"); lume_setting_set("grid", 0);
    ap(LB_R2); lume_tick(16); capas(); tela("jogos-letra", false); lume_setting_set("vista", 0);
    {   // 2.6.4: ROM da biblioteca tem "Apagar do disco" nas opções; a janela começa em Cancelar e só Apagar pede ao app
        int r = -1; for (int i = 0; i < nVis; i++) if (games[vis[i]].rom) { r = i; break; }
        if (r < 0) falha("apagar: nenhuma ROM em Jogos");
        else {
            sel = r; zone = Z_GRID; ensureVisible(); ap(LB_TRIANGLE); int k = -1; for (int i = 0; i < nActOpts; i++) if (actOpts[i] == OP_APAGAR) k = i;
            if (k < 0) falha("ROM sem Apagar do disco nas opções");
            else {
                actSel = k; ap(LB_CROSS); if (!apgOn) falha("Apagar do disco não perguntou antes"); tela("apagar-rom");
                ap(LB_CROSS); if (apgOn || nPed) falha("Cancelar apagou ou não fechou");
                ap(LB_TRIANGLE); actSel = k; ap(LB_CROSS); ap(LB_LEFT); ap(LB_CROSS);
                if (nPed != 1 || pedidos[0][0] != LUME_ACT_APAGAR_ROM || pedidos[0][1] != vis[r]) falha("Apagar não pediu ao app para apagar a ROM");
            }
        }
    }
    semApp = true; lume_remove_roms(); pedeJogos(); tela("jogos-abrindo"); semApp = false; app();
    // Loja
    vai(TAB_LOJA); tela("loja"); ap(LB_DOWN); ap(LB_RIGHT, 3); tela("loja-foco"); ap(LB_CROSS); tela("detalhes"); ap(LB_RIGHT); tela("detalhes-favoritar"); ap(LB_CIRCLE);
#ifdef LUME_LINUX
    for (int i = 0; i < nVis; i++) if (groupSize(vis[i]) > 1) { sel = i; break; } ensureVisible(); ap(LB_CROSS); tela("detalhes-varias-opcoes"); ap(LB_CIRCLE);
#else
    // 2.6.9: a Loja só tem Jogos (sem fileira de consoles) e ROMs (com a fileira)
    ap(LB_CIRCLE); ap(LB_UP); if (nSecao() != 2) falha("a Loja tem %d seções (devia ter Jogos e ROMs)", nSecao());
    ap(LB_RIGHT); tela("loja-roms"); if (storeSec() != SEC_ROMS) falha("a segunda seção da Loja não é ROMs");
    ap(LB_LEFT); if (storeSec() != SEC_GAMES || chipN()) falha("Jogos da Loja ainda tem filtro de console");
    ap(LB_DOWN); for (int i = 0; i < nVis; i++) if (groupSize(vis[i]) > 1) { sel = i; break; } ensureVisible(); ap(LB_CROSS); tela("detalhes-varias-opcoes"); ap(LB_CIRCLE);
#endif
    ap(LB_OPTIONS); tela("loja-filtros"); ap(LB_DOWN, 8); tela("loja-filtros-fim"); ap(LB_CIRCLE);
    ap(LB_SQUARE); tela("busca"); ap(LB_CROSS); tela("busca-com-texto"); ap(LB_CROSS, 4); tela("busca-sem-resultado"); ap(LB_CIRCLE); espera(6000); tela("loja-busca-vazia"); ap(LB_SQUARE); ap(LB_SQUARE, 6); ap(LB_CIRCLE); espera(6000);
    // downloads
    baixando(); vai(TAB_LOJA); tela("loja-com-estados"); vai(TAB_DOWNLOADS); tela("downloads"); ap(LB_TRIANGLE); tela("downloads-opcoes"); ap(LB_CIRCLE);
    for (int i = 0; i < 12 && queue[queueFind(dlFoco)].state != LUME_DL_FAILED; i++) ap(LB_DOWN); tela("downloads-erro"); ap(LB_TRIANGLE); tela("downloads-opcoes-erro"); ap(LB_CIRCLE); ap(LB_DOWN, 9); tela("downloads-fim"); lume_sync_state(2, 40, 900, 0, ""); tela("downloads-capas"); lume_sync_state(0, 0, 0, 0, "");
    // emuladores
    ap(LB_L1);   // de Downloads para Emuladores
    if (MODO_EMU) {
        // 2.6.8: a aba abre sem perguntar; o banner do fim (seta para baixo e X) entra no modo emulador
        if (emuPergunta || tab != TAB_LIB || emuModo) falha("modo emulador: L1 até Emuladores não abriu a aba sem perguntar");
        ap(LB_DOWN, 12); if (!emuBanner) falha("modo emulador: seta para baixo não chegou ao banner"); tela("emulador-banner");
        ap(LB_UP); if (emuBanner) falha("modo emulador: seta para cima não saiu do banner"); ap(LB_DOWN, 12);
        ap(LB_CROSS); if (!emuModo || tab != TAB_LIB || lume_pode_recarregar()) falha("modo emulador: X no banner não entrou só nos emuladores");
    }
    vai(TAB_LIB); tela("emuladores"); ap(LB_DOWN); ap(LB_RIGHT, 2); tela("emuladores-foco"); ap(LB_TRIANGLE); tela("emuladores-opcoes"); ap(LB_CIRCLE); ap(LB_DOWN, 6); tela("emuladores-fim"); ap(LB_UP, 9); tela("emuladores-botao");
    ap(LB_DOWN); ap(LB_CROSS); tela("console"); ap(LB_UP); tela("console-fileira"); ap(LB_UP); tela("console-botoes"); ap(LB_CIRCLE, 2);
    if (MODO_EMU) {
        ap(LB_CIRCLE); if (!emuPergunta || !emuSaindo) falha("modo emulador: Bola nos consoles não perguntou se sai"); tela("emulador-sair");
        ap(LB_CIRCLE); if (!emuModo) falha("modo emulador: Ficar saiu do modo");
        ap(LB_R1); ap(LB_CROSS); if (emuModo || tab != TAB_JOGOS) falha("modo emulador: Sair não voltou para Jogos");
    }
}
#ifdef LUME_LINUX
static void salas(int e, const char* a = "") {
    lume_comm_ui_begin(e, a); for (int i = 0; i < 9; i++) lume_comm_ui_rule("Regra inventada para o teste: respeite as pessoas, não passe dados pessoais na sala e avise se vir algo errado.");
    if (e == 2) {
        lume_comm_ui_room("geral", "Conversa sobre tudo", 12, 40); for (int i = 0; i < 11; i++) { char n[40]; snprintf(n, sizeof n, i == 4 ? "sala-com-nome-bem-comprido-%d" : "sala-%d", i); lume_comm_ui_room(n, "Tema inventado da sala, com um texto que ocupa mais de uma linha", i, 9); }
        if (commAberta >= 0) for (int i = 0; i < 20; i++) lume_comm_ui_msg(i % 3 ? "Pessoa Teste" : "Jogador Teste", i % 4 ? "Mensagem inventada curta" : "Mensagem inventada comprida, para ver como o texto quebra em várias linhas dentro da conversa sem passar da borda do painel.", "10:32", i % 3 == 0);
    }
    lume_comm_ui_end();
}
static void abreAjuste(int tp) { vai(TAB_SETTINGS); ajMonta(); for (int i = 0; i < nAj; i++) if (ajs[i].tipo == tp) ajSel = i; ap(LB_CROSS); }
// Aba TV e, com X, o modo TV (fora dele L1/R1 trocam de aba)
static void entraTv() { vai(TAB_IPTV); if (!ivDentro) ap(LB_CROSS); }
// TV ao vivo (linux/tests/iptv/iptv-falso.cpp): lista vazia, prévia depois de 1 s, grupos, tela cheia, erro, listas e busca
static void telasTvAoVivo() {
    iptvFalsoVazio(1); vai(TAB_IPTV); tela("tv-ao-vivo-vazia"); if (!escrito("Nenhuma lista de canais ainda")) falha("a TV ao vivo vazia não diz como começar");
    ap(LB_CROSS); if (!ivJanListas) falha("X na TV ao vivo vazia não abriu as listas"); ap(LB_CIRCLE);
    iptvFalsoVazio(0); ivSecao = IVS_VIVO; ivZona = 1; ivRemonta(false); espera(1500);
    if (!fTocando.empty()) falha("na aba TV, fora do modo TV, um canal começou a tocar escondido"); ap(LB_CROSS); if (!ivDentro) falha("X na aba TV não entrou no modo TV"); ivGrupo = 0; ivZona = 1; ivCanal = 0; ivRemonta(false); tela("tv-ao-vivo");
    if (ivGrupos.size() != 8) falha("a TV ao vivo tem %d grupos (devia ter Todos, Favoritos, Vistos e os 5 da lista)", (int)ivGrupos.size());
    ap(LB_DOWN, 3); int t0 = fTocou; espera(300); if (fTocou != t0) falha("a prévia começou antes de 1 s"); espera(1000);
    if (fTocou != t0 + 1 || ivEstado != LUME_IPTV_TOCANDO) falha("a prévia não começou depois de 1 s parado no canal"); tela("tv-ao-vivo-previa");
    ap(LB_DOWN, 2); espera(1300); tela("tv-ao-vivo-nome-comprido");
    ap(LB_LEFT); ap(LB_DOWN); if (ivVis.size() != 1) falha("Favoritos tem %d canais (devia ter 1)", (int)ivVis.size()); tela("tv-ao-vivo-favoritos");
    ap(LB_DOWN, 4); tela("tv-ao-vivo-grupo-comprido");
    ap(LB_RIGHT); ap(LB_CROSS); if (!ivCheia) falha("X no canal não abriu a tela cheia"); tela("tv-ao-vivo-cheia");
    int c = ivCanal; ap(LB_DOWN); if (ivCanal != c + 1 || fTocando != lume_iptv_canais()[ivVis[ivCanal]].url) falha("baixo na tela cheia não trocou de canal"); tela("tv-ao-vivo-cheia-faixa");
    ap(LB_R1); if (tab != TAB_IPTV || !ivCheia) falha("R1 na tela cheia saiu da TV");
    espera(6000); tela("tv-ao-vivo-cheia-sem-faixa"); ap(LB_CIRCLE); if (ivCheia) falha("Bola não saiu da tela cheia");
    ap(LB_LEFT); ap(LB_UP, 9); ap(LB_RIGHT); ap(LB_DOWN, 6); espera(1300); if (ivEstado != LUME_IPTV_ERRO) falha("o canal com erro não mostrou o erro"); tela("tv-ao-vivo-erro");
    ap(LB_CROSS); tela("tv-ao-vivo-cheia-erro"); ap(LB_CIRCLE);
    ap(LB_OPTIONS); if (!ivJanListas) falha("OPTIONS não abriu as listas"); tela("tv-ao-vivo-listas"); ap(LB_TRIANGLE); tela("tv-ao-vivo-listas-tirar"); ap(LB_UP);
    // lista da conta Lume: selo "Na conta", não sai pelo Bartop; sem conta, a dica de vincular
    ap(LB_DOWN, 2); tela("tv-ao-vivo-listas-conta"); if (!escritoParte("Na conta")) falha("a lista da conta não mostra o selo Na conta");
    ap(LB_TRIANGLE, 2); if (lume_iptv_listas().size() != 4) falha("Triângulo tirou a lista da conta pelo Bartop");
    iptvFalsoVinculado(0); tela("tv-ao-vivo-listas-sem-conta"); if (!escritoParte("Vincule este Bartop")) falha("sem conta, a janela das listas não diz para vincular"); iptvFalsoVinculado(1);
    ap(LB_UP, 2); ap(LB_DOWN, 4); ap(LB_CROSS); if (!ivTeclado || !ivTecEndereco) falha("Adicionar lista não abriu o teclado"); tela("tv-ao-vivo-endereco"); ap(LB_CIRCLE, 2);
    ap(LB_SQUARE); ap(LB_UP); ap(LB_RIGHT, 4); ap(LB_CROSS); tela("tv-ao-vivo-busca"); ap(LB_OPTIONS);
    if (ivTeclado || ivGrupos.empty() || ivGrupos[0].tipo != IVG_BUSCA || ivVis.size() != 15) falha("a busca por 5 achou %d canais (devia achar 15)", (int)ivVis.size()); tela("tv-ao-vivo-busca-resultado");
    ap(LB_SQUARE); ap(LB_CIRCLE); if (ivBusca[0]) falha("Bola no teclado não limpou a busca");
    vai(TAB_JOGOS); if (!fTocando.empty() || ivCheia) falha("sair da aba TV ao vivo não parou o canal");
}
// Lista com filmes e séries (iptv-falso.cpp, fMisto): início com os cartões, Filmes (pastas, capa, tela cheia, fim),
// Séries (série, temporadas, episódios em ordem, o próximo episódio sozinho) e a volta pela Bola até o início.
static void telasTvFilmesSeries() {
    ivSecao = IVS_VIVO; ivInicioSel = 0; ivSerie = -1; ivJanListas = false; ivTeclado = false;   // as telas rodam duas vezes (tema escuro e claro)
    iptvFalsoMisto(1); entraTv(); espera(200);
    if (ivNTipo[0] != 64 || ivNTipo[1] != 6 || ivNTipo[2] != 7) falha("a lista mista contou %d canais, %d filmes, %d episódios (devia 64, 6, 7)", ivNTipo[0], ivNTipo[1], ivNTipo[2]);
    if (ivSeries.size() != 2) falha("os 7 episódios viraram %d séries (devia 2)", (int)ivSeries.size());
    ivZona = 0; ap(LB_CIRCLE); if (ivSecao != IVS_INICIO) falha("Bola nos grupos da TV ao vivo não voltou ao início");
    tela("tv-inicio"); if (!escrito("Filmes") || !escrito("Séries")) falha("o início não mostra os cartões Filmes e Séries");
    ap(LB_RIGHT); ap(LB_CROSS); if (ivSecao != IVS_FILMES) falha("X no cartão Filmes não abriu os filmes");
    if (ivGrupos.size() != 5 || ivVis.size() != 6) falha("Filmes: %d grupos e %d filmes (devia 5 e 6)", (int)ivGrupos.size(), (int)ivVis.size());
    for (int i : ivVis) if (lume_iptv_canais()[i].tipo != LUME_M3U_FILME) falha("um canal ou episódio apareceu em Filmes");
    tela("tv-filmes"); ap(LB_CROSS); ap(LB_DOWN); espera(1300);
    if (!fTocando.empty()) falha("filme começou a tocar sem X (filme não tem prévia)"); tela("tv-filmes-detalhe");
    ap(LB_CROSS); if (!ivCheia || fTocando.find("/movie/") == std::string::npos) falha("X no filme não abriu em tela cheia"); espera(100); tela("tv-filmes-cheia");
    iptvFalsoFim(); espera(100); if (!ivCheia || ivEstado != LUME_IPTV_FIM) falha("o fim do filme não ficou na tela"); tela("tv-filmes-fim");
    ap(LB_CIRCLE); espera(100); if (ivCheia || !fTocando.empty()) falha("Bola no filme não saiu ou o filme seguiu tocando");
    ap(LB_LEFT); ap(LB_CIRCLE); ap(LB_RIGHT); ap(LB_CROSS); if (ivSecao != IVS_SERIES || !ivNasSeries() || ivVis.size() != 2) falha("Séries não abriu com as 2 séries");
    tela("tv-series"); ap(LB_CROSS); ap(LB_CROSS);
    if (ivSerie < 0 || ivGrupos.size() != 2 || ivVis.size() != 3) falha("a série não abriu com 2 temporadas e 3 episódios na primeira");
    else {
        const std::vector<LumeCanal>& C = lume_iptv_canais();
        for (int k = 0; k < 3; k++) if (C[ivVis[k]].temporada != 1 || C[ivVis[k]].episodio != k + 1) falha("os episódios da temporada 1 não estão em ordem");
    }
    tela("tv-series-episodios"); ap(LB_DOWN, 2); ap(LB_CROSS); if (!ivCheia) falha("X no episódio não abriu em tela cheia");
    iptvFalsoFim(); espera(100);
    if (ivGrupo != 1 || ivCanal != 0 || fTocando != lume_iptv_canais()[ivVis[0]].url || lume_iptv_canais()[ivVis[0]].temporada != 2) falha("no fim do último episódio da temporada 1 não começou o primeiro da 2");
    tela("tv-series-proximo"); ap(LB_CIRCLE); ap(LB_LEFT); ap(LB_CIRCLE);
    if (ivSerie >= 0 || ivVis.size() != 2) falha("Bola nas temporadas não voltou para a lista de séries"); tela("tv-series-de-volta");
    ap(LB_LEFT); ap(LB_CIRCLE); if (ivSecao != IVS_INICIO) falha("Bola nas pastas das séries não voltou ao início");
    vai(TAB_JOGOS); iptvFalsoMisto(0); if (!fTocando.empty()) falha("sair da aba deixou algo tocando");
}
// Modo TV em tela inteira: sem a barra de abas do Lume, com as seções e a busca no topo; L1/R1 passam pelas seções
// e só depois da última seguem para a próxima aba; Bola no início sai do modo TV e fica na aba TV.
static void telasTvTelaInteira() {
    ivSecao = IVS_INICIO; ivInicioSel = 0; ivSerie = -1; ivJanListas = false; ivTeclado = false; ivBusca[0] = 0;
    iptvFalsoMisto(1); vai(TAB_JOGOS); entraTv(); espera(200);
    if (tab != TAB_IPTV || ivSecao != IVS_INICIO) falha("X na aba TV não abriu o início da TV");
    tela("tv-tela-inteira");
    if (escrito(TAB_NAME[TAB_JOGOS]) || escrito(TAB_NAME[TAB_SETTINGS])) falha("a barra de abas do Lume aparece dentro da TV");
    if (!escrito("Filmes") || !escrito("Séries") || !escrito("TV ao vivo") || !escrito("Buscar")) falha("o topo da TV não mostra as seções e a busca");
    ap(LB_R1); if (tab != TAB_IPTV || ivSecao != IVS_VIVO) falha("R1 no início da TV não foi para TV ao vivo");
    ap(LB_R1); if (tab != TAB_IPTV || ivSecao != IVS_FILMES) falha("R1 não foi para Filmes"); tela("tv-tela-inteira-filmes");
    ap(LB_SQUARE); if (!ivTeclado) falha("Quadrado em Filmes não abriu a busca"); ap(LB_CROSS); ap(LB_OPTIONS);
    if (!ivBusca[0]) falha("a busca não ficou no topo"); tela("tv-tela-inteira-busca"); if (!escrito(ivBusca)) falha("o texto buscado não aparece no topo");
    ap(LB_R1); if (tab != TAB_IPTV || ivSecao != IVS_SERIES || ivBusca[0]) falha("R1 não foi para Séries (com a busca limpa)");
    ap(LB_L1, 3); if (tab != TAB_IPTV || ivSecao != IVS_INICIO) falha("L1 não voltou pelas seções até o início");
    ap(LB_R1, 4); if (tab == TAB_IPTV) falha("R1 depois de Séries não seguiu para a próxima aba");
    vai(TAB_JOGOS); entraTv(); ivSecao = IVS_INICIO; ivRemonta(false);
    ap(LB_CIRCLE); if (tab != TAB_IPTV || ivDentro) falha("Bola no início não saiu do modo TV para a aba TV");
    entraTv(); ivSecao = IVS_INICIO; ivRemonta(false); ap(LB_RIGHT); ap(LB_CROSS); ap(LB_CIRCLE);
    if (tab != TAB_IPTV || ivSecao != IVS_INICIO) falha("Bola nos grupos de Filmes devia voltar ao início, não sair"); ap(LB_CIRCLE);
    iptvFalsoMisto(0); vai(TAB_JOGOS);
}
// Filme e episódio em tela cheia: as setas nunca trocam de filme (para os lados voltam 10 s e avançam 30 s; cima e
// baixo mudam o volume). X mostra os botões na tela com o foco em Pausar; somem sozinhos com o filme rodando e ficam
// com ele pausado. Bola com os botões abertos só esconde; a segunda sai. Série: botões de episódio anterior e próximo.
static void telasTvFilmeControles() {
    ivSecao = IVS_INICIO; ivInicioSel = 0; ivSerie = -1; ivJanListas = false; ivTeclado = false; ivBusca[0] = 0;
    iptvFalsoMisto(1); vai(TAB_JOGOS); entraTv(); espera(200);
    ap(LB_RIGHT); ap(LB_CROSS); if (ivSecao != IVS_FILMES) falha("X no cartão Filmes não abriu os filmes");
    ap(LB_CROSS); ap(LB_CROSS); if (!ivCheia || fTocando.find("/movie/") == std::string::npos) { falha("X no filme não abriu em tela cheia"); return; }
    std::string filme = fTocando; fPulos = 0; fVolume = 100;
    ap(LB_DOWN); ap(LB_UP); ap(LB_DOWN);
    if (fTocando != filme) falha("cima e baixo trocaram de filme (só os canais trocam assim)");
    if (fVolume >= 100) falha("baixo no filme não abaixou o volume");
    ap(LB_RIGHT); if (fTocando != filme || fPulos != 30) falha("direita no filme não avançou 30 s (pulou %.0f)", fPulos);
    ap(LB_LEFT); if (fTocando != filme || fPulos != 20) falha("esquerda no filme não voltou 10 s (pulou %.0f)", fPulos);
    ap(LB_CROSS); tela("tv-filme-botoes");
    if (!escrito("Pausar") || !escritoParte("10 s") || !escritoParte("30 s")) falha("X no filme não mostrou os botões");
    if (escrito("Próximo episódio")) falha("o filme mostrou botão de episódio");
    ap(LB_CROSS); if (!fPausado) falha("X no botão Pausar não pausou");
    espera(7000); tela("tv-filme-pausado"); if (!escrito("Continuar")) falha("pausado, os botões sumiram ou não mostram Continuar");
    ap(LB_LEFT); ap(LB_CROSS); if (fPulos != 10 || fTocando != filme) falha("o botão de 10 s para trás não voltou");
    ap(LB_RIGHT, 2); ap(LB_CROSS); if (fPulos != 40) falha("o botão de 30 s para frente não avançou");
    espera(7000); tela("tv-filme-sem-botoes"); if (escrito("Pausar") || escrito("Continuar")) falha("os botões não sumiram sozinhos com o filme rodando");
    ap(LB_CROSS); ap(LB_CIRCLE); if (!ivCheia || fTocando != filme) falha("Bola com os botões abertos saiu do filme (devia só esconder)");
    ap(LB_CIRCLE); if (ivCheia) falha("a segunda Bola não saiu do filme");
    ap(LB_R1); if (ivSecao != IVS_SERIES) { falha("R1 em Filmes não foi para Séries"); return; }
    ap(LB_CROSS); ap(LB_CROSS); ap(LB_CROSS);
    if (!ivCheia || ivSerie < 0) { falha("X no primeiro episódio não abriu em tela cheia"); return; }
    const std::vector<LumeCanal>& C = lume_iptv_canais(); std::string ep = fTocando;
    ap(LB_DOWN); ap(LB_UP); if (fTocando != ep) falha("cima e baixo trocaram de episódio");
    ap(LB_CROSS); tela("tv-serie-botoes");
    if (!escrito("Próximo episódio") || !escrito("Episódio anterior") || !escrito("Pausar")) falha("X no episódio não mostrou os botões de episódio");
    ap(LB_RIGHT, 2); ap(LB_CROSS);
    if (ivVis.size() < 2 || fTocando != C[ivVis[1]].url) falha("o botão Próximo episódio não passou para o episódio 2");
    ap(LB_CIRCLE); ap(LB_CIRCLE); ap(LB_LEFT); ap(LB_CIRCLE); ap(LB_LEFT); ap(LB_CIRCLE);
    iptvFalsoMisto(0); vai(TAB_JOGOS);
}
// Aba TV no Bartop: L1/R1 passam por ela como por qualquer aba (a barra de abas fica à vista e nada prende o L1/R1).
// X entra no modo TV (botão Entrar na TV); lá dentro L1/R1 passam pelas seções; Bola no início volta para a aba TV.
static void telasTvEntrar() {
    ivSecao = IVS_INICIO; ivInicioSel = 0; ivSerie = -1; ivJanListas = false; ivTeclado = false; ivBusca[0] = 0;
    iptvFalsoMisto(1); vai(TAB_JOGOS); vai(TAB_IPTV); espera(200);
    tela("tv-entrada");
    if (!escrito(TAB_NAME[TAB_JOGOS]) || !escrito("Entrar na TV")) falha("chegar na aba TV com R1 já entrou no modo TV (devia mostrar as abas e o botão Entrar na TV)");
    ap(LB_R1); if (tab != navTabStep(TAB_IPTV, 1)) falha("R1 na aba TV não passou para a próxima aba");
    ap(LB_L1); if (tab != TAB_IPTV) falha("L1 não voltou para a aba TV");
    ap(LB_L1); if (tab != navTabStep(TAB_IPTV, -1)) falha("L1 na aba TV não passou para a aba anterior");
    ap(LB_R1); ap(LB_CROSS); tela("tv-entrou");
    if (tab != TAB_IPTV || escrito(TAB_NAME[TAB_JOGOS]) || !escrito("Buscar")) falha("X na aba TV não entrou no modo TV");
    ap(LB_R1); if (tab != TAB_IPTV || ivSecao != IVS_VIVO) falha("dentro da TV, R1 não foi para TV ao vivo");
    ap(LB_R1); if (tab != TAB_IPTV || ivSecao != IVS_FILMES) falha("dentro da TV, R1 não foi para Filmes");
    ap(LB_L1, 2); if (tab != TAB_IPTV || ivSecao != IVS_INICIO) falha("dentro da TV, L1 não voltou ao início");
    ap(LB_CIRCLE); if (tab != TAB_IPTV) falha("Bola no início da TV saiu da aba TV (devia voltar para a entrada)");
    tela("tv-entrada-de-volta"); if (!escrito(TAB_NAME[TAB_JOGOS]) || !escrito("Entrar na TV")) falha("Bola no início da TV não saiu do modo TV");
    ap(LB_R1); if (tab != navTabStep(TAB_IPTV, 1)) falha("depois de sair da TV, R1 não passou para a próxima aba");
    iptvFalsoMisto(0); vai(TAB_JOGOS);
}
static void telasBartop() {
    vai(TAB_COMM); commAberta = -1; salas(0); tela("comunidade-sem-conta"); salas(1); tela("comunidade-abrindo"); if (!escrito("Abrindo a Comunidade…")) falha("não diz que está abrindo");
    salas(1, "Sem conexão com a Comunidade (rede inventada)"); tela("comunidade-sem-conexao"); if (escrito("Abrindo a Comunidade…") || !escrito("A Comunidade não abriu")) falha("sem conexão e ainda diz que está abrindo");
    salas(3); tela("comunidade-regras"); salas(4, "Você não pode entrar agora (texto inventado)."); tela("comunidade-sem-permissao");
    salas(2); ap(LB_DOWN, 9); tela("comunidade-salas"); ap(LB_UP, 11); ap(LB_CROSS); salas(2); tela("comunidade-sala"); ap(LB_CROSS); for (int i = 0; i < 12; i++) { ap(LB_RIGHT); ap(LB_CROSS); } tela("comunidade-teclado"); ap(LB_CIRCLE, 2);
    abreAjuste(AJ_ENERGIA); tela("energia"); ap(LB_CIRCLE); abreAjuste(AJ_WIFI); tela("wifi-procurando"); lume_wifi_ui_comeco(); lume_wifi_ui_rede("a", "Casa Inventada", 90, 1, 1, 1); lume_wifi_ui_rede("b", "Vizinho Inventado 5G com um nome de rede bem comprido mesmo, sem fim", 60, 1, 0, 0);
    for (int i = 0; i < 9; i++) lume_wifi_ui_rede("c", "Rede Inventada", 20 + i * 8, i % 3, 0, 0); lume_wifi_ui_pronto("11 redes por perto"); tela("wifi"); ap(LB_DOWN); ap(LB_CROSS); ap(LB_CROSS, 9); tela("wifi-senha"); ap(LB_CIRCLE); ap(LB_DOWN, 10); tela("wifi-fim"); ap(LB_CIRCLE);
    abreAjuste(AJ_CTL); lume_controles_ui_comeco(); for (int i = 0; i < 7; i++) { char id[20]; snprintf(id, 20, "AA:BB:CC:00:00:%02d", i); lume_controles_ui_um(id, i == 2 ? "Controle Inventado com um Nome Muito Comprido Mesmo" : "Controle de PS4", i == 0, i ? -1 : 45); }
    lume_controles_ui_fim(1); lume_controles_ui_pronto("Pronto. Nenhum controle novo por perto."); tela("controles"); ap(LB_CIRCLE); lume_remote_prompt("PC Inventado com Nome Comprido", "123456"); tela("acesso-remoto"); ap(LB_CIRCLE);
    lume_update_restart_prompt("9.9.10"); tela("atualizacao-reiniciar"); ap(LB_CIRCLE);
    telasTvAoVivo(); telasTvFilmesSeries(); telasTvTelaInteira(); telasTvFilmeControles(); telasTvEntrar();
}
#endif
// O texto mais comprido que a lista da conta mostra em Ajustes (listaTexto, em lume_lista_app.h) cabe inteiro.
static void ajusteConta() {
    const char* l = LUME_LINUX_OU("Sem internet, lista guardada: 50000 itens. O Bartop recebe só as ROMs. Quem muda a lista é a sua conta principal. Fora daqui: 12000 sem emulador, 1200 de console desconhecido, 1200 por outro motivo.",
        "Sem internet, lista guardada: 50000 itens. Quem muda a lista é a sua conta principal. Fora daqui: 12000 sem emulador, 1200 de console desconhecido, 1200 por outro motivo.");
    int s = ajSel; for (int i = 0; i < nAj; i++) if (ajs[i].tipo == AJ_NUVEM && !ajs[i].i) ajSel = i;
    lume_conta_ajuda(l); tela("ajustes-conta"); if (strcmp(ajAjuda(ajs[ajSel]), l)) falha("o texto da lista da conta não aparece");
    if (wrapText(LF_R24, 0, 0, l, T->apoio, LARG() - 8, 34, 9, false) > 2) falha("o texto da lista da conta não cabe em duas linhas"); lume_conta_ajuda(""); ajSel = s;
}
static void todas() {
    monta(SW);
    for (temaT = 0; temaT < 2; temaT++) {
        lume_setting_set("tema", temaT); lume_setting_set("vista", 0); lume_setting_set("grid", 0); telasComuns();
#ifdef LUME_LINUX
        telasBartop();
#endif
        vai(TAB_SETTINGS); ap(LB_UP, 60); tela("ajustes"); ajusteConta(); ap(LB_CROSS); tela("avatar"); ap(LB_CIRCLE); ap(LB_DOWN, 10); tela("ajustes-meio"); ap(LB_DOWN, 60); tela("ajustes-fim"); ap(LB_UP, 60);
        static uint8_t qr[33 * 33]; for (int i = 0; i < 33 * 33; i++) qr[i] = (i * 7) % 3 == 0;
        lume_pair_show("ABC123", "https://example.com/conectar/endereco", qr, 33, "Esperando você confirmar no celular"); tela("conta-qr"); lume_pair_show("", "", 0, 0, "Pedindo o código…"); tela("conta-qr-esperando"); lume_pair_hide(); lume_account_prompt(1); tela("conta-convite"); lume_account_prompt(0);
        lume_update_prompt("9.9.10", "Notas inventadas da versão nova: telas mais claras, letras maiores, capas mais nítidas e correções em várias partes do Lume, descritas aqui num texto comprido o bastante para ocupar algumas linhas da janela."); tela("atualizacao"); ap(LB_CIRCLE);
        espera(8000); lume_toast("Aviso bem comprido inventado para ver se cabe inteiro na tela sem passar das bordas dos lados nem encostar nas abas lá de cima"); tela("aviso", false); espera(15000);
        vai(TAB_JOGOS); lume_sync_state(1, 0, 400, 0, ""); std::vector<uint8_t> p; for (int i = 0; i < 12; i++) { capaDe(i * 5, p, 240, 320); lume_set_cover(vis[i % imax(1, nVis)], p.data(), 240, 320); }
        lume_sync_state(1, 120, 400, 3, "Capas do console inventado"); tela("preparando"); lume_sync_state(3, 0, 400, 9, ""); tela("preparando-erro"); lume_sync_state(0, 0, 0, 0, ""); assenta();
        while (nQueue) lume_dl_remove(queue[0].game);
    }
    temaT = 2; telasDoJogo(); lume_setting_set("tema", 0);
}

// ---------------------------------------------------------------- navegação: tudo é alcançado e dá para voltar
static void navegaJogos(int v) {
    lume_setting_set("vista", v); vai(TAB_JOGOS); if (nVis < 100) falha("Jogos só tem %d", nVis);
    if (zone != Z_GRID) ap(LB_DOWN); ap(LB_CIRCLE); if (zone == Z_GRID) falha("Círculo em Jogos não sobe para a fileira"); ap(LB_DOWN); while (sel > 0) ap(v && sel % COLS == 0 ? LB_UP : LB_LEFT);
    std::vector<bool> viu(nVis); int passos = 0;
    while (passos++ < 4000) { viu[sel] = true; int s = sel; ap(LB_RIGHT); if (sel != s) continue; if (!v) break; while (sel % COLS) ap(LB_LEFT); s = sel; ap(LB_DOWN); if (sel == s) break; }
    int f = 0; for (bool b : viu) f += !b; if (f) falha("%d jogos não são alcançados (%s)", f, v ? "grade" : "estante");
    while (zone == Z_GRID && passos++ < 9000) ap(LB_UP); if (zone != Z_FILTER) falha("Cima não chega na fileira");
    int n = chipN(); ap(LB_LEFT, 40); for (int i = 0; i < n; i++) { if (rowSel != i) falha("a fileira parou em %d", i); ap(LB_RIGHT); }
    for (int i = 0; i < n; i++) {
        ap(LB_LEFT, 20); ap(LB_RIGHT, i); ap(LB_CROSS); if (chipSel() != i) falha("o botão %d da fileira não abre", i);
        if (zone == Z_GRID) ap(LB_CIRCLE); if (zone != Z_FILTER) falha("não dá para voltar à fileira depois do botão %d", i);
    }
    ap(LB_LEFT, 20); ap(LB_CROSS);
}
static void navega() {
    telaNome = "navegação"; temaT = 0; contagem(20); if (NAV_TABS[0] != TAB_JOGOS) falha("a primeira aba não é Jogos");
    // 2.6.8: no PS4 a volta passa por Emuladores sem perguntar nada (antes: "Entrar ou Pular" a cada passagem).
    int t = tab, nv = NAV_TAB_COUNT; for (int i = 0; i < nv; i++) { ap(LB_R1); if (emuPergunta) falha("R1 abriu a pergunta do modo emulador"); } if (tab != t) falha("R1 não dá a volta nas abas");
    for (int i = 0; i < nv; i++) { ap(LB_L1); if (emuPergunta) falha("L1 abriu a pergunta do modo emulador"); } if (tab != t) falha("L1 não dá a volta nas abas");
    navegaJogos(0); navegaJogos(1);
    vai(TAB_LIB);
    for (int c = 0; c < nCon; c++) {
        while (zone != Z_GRID) ap(LB_DOWN); while (conSel >= CON_COLS) ap(LB_UP); ap(LB_LEFT, CON_COLS); ap(LB_DOWN, c / CON_COLS); ap(LB_LEFT, conSel % CON_COLS); ap(LB_RIGHT, c % CON_COLS); if (conSel != c) { falha("o console %d não é alcançado", c); continue; }
        ap(LB_CROSS); if (libLevel != 1 || libSys != conList[c] || !nVis) falha("o console %d não abre", c); ap(LB_CIRCLE); if (libLevel || conSel != c) falha("Círculo não volta para o console %d", c);
    }
    vai(TAB_SETTINGS); ap(LB_UP, 70); ajMonta(); std::vector<bool> viu(nAj); for (int i = 0; i < 80; i++) { viu[ajSel] = true; ap(LB_DOWN); }
    for (int i = 0; i < nAj; i++) if (ajs[i].tipo != AJ_TITULO && !viu[i]) falha("o ajuste %d não é alcançado", i);
    auto tem = [](int tp, int i) { for (int k = 0; k < nAj; k++) if (ajs[k].tipo == tp && ajs[k].i == i) return true; return false; };
    for (int i = 0; i < NSET; i++) if (!tem(AJ_OPCAO, i)) falha("a opção %s não está em Ajustes", SETTINGS[i].key);
    for (int i = 0; i < NCLOUD; i++) if (!tem(AJ_NUVEM, i)) falha("%s não está em Ajustes", CLOUD_LABEL[i]);
    ap(LB_UP, 80); if (ajSel != 1) falha("não dá para voltar ao começo dos Ajustes");
    // Downloads: o foco segue o item, mesmo quando ele termina e muda de grupo; X num item da fila não cancela
    vai(TAB_DOWNLOADS); for (int k = 0, i = 0; i < nGames && k < 3; i++) if (games[i].romDl) { lume_dl_set(i, k ? LUME_DL_QUEUED : LUME_DL_DOWNLOADING, 0, 0, 0, 0, ""); k++; }
    espera(500); ap(LB_UP, 5); int f = queue[0].game; lume_dl_set(f, LUME_DL_DONE, 1, 0, 0, 1, ""); espera(500); ap(LB_CROSS);
    if (nPed != 1 || pedidos[0][0] != LUME_ACT_PLAY || pedidos[0][1] != f) falha("o foco de Downloads não seguiu o item que terminou");
    ap(LB_UP, 9); ap(LB_CROSS); if (!actMenu || nPed) falha("X num item da fila tem que abrir as opções, não cancelar"); ap(LB_CIRCLE); while (nQueue) lume_dl_remove(queue[0].game);
    // favoritos: gravados, lidos e os mesmos depois de ler as pastas de novo
    lume_setting_set("vista", 0); vai(TAB_JOGOS); espera(500); if (zone != Z_GRID) ap(LB_DOWN); nFav = 0; std::string a = games[vis[sel]].title; int sa = games[vis[sel]].sys; ap(LB_TRIANGLE); ap(LB_DOWN, 2); ap(LB_CROSS);
    char b[200]; int n = lume_fav_dump(b, sizeof b); if (n != 17 || !lume_fav_dirty()) falha("favorito não foi para o arquivo (%d)", n);
    nFav = 0; lume_fav_load(b, n); lume_remove_roms(); lume_library_updated(); app(); int q = 0; bool igual = false; for (int i = 0; i < nGames; i++) if (ehFavorito(i)) { q++; igual = a == games[i].title && sa == games[i].sys; } if (q != 1 || !igual) falha("favorito mudou depois de ler as pastas (%d)", q);
}
// Lista nova com o app aberto: não troca com janela ou Filtros abertos e, depois da troca, cada aba continua certa.
// 2.6.8: ROM que baixou mas não extraiu mostra "Descompactar" (o Tentar de novo só descompacta); falha comum segue "Tentar de novo".
// 2.6.9: na aba Emuladores, OPTIONS entra no modo emulador de qualquer ponto
static void emuOpcoes() {
    if (!MODO_EMU) return;
    telaNome = "modo emulador com OPTIONS"; vai(TAB_LIB); if (emuModo) { falha("já estava no modo emulador"); return; }
    ap(LB_OPTIONS); if (!emuModo || tab != TAB_LIB) falha("OPTIONS não entrou no modo emulador");
    ap(LB_CIRCLE); ap(LB_CROSS); if (emuModo) falha("não saiu do modo emulador");
}
static void descompactar() {
    telaNome = "descompactar"; lume_begin_catalog();
    int a = lume_add_avulso("https://example.com/jogo-teste.7z", "Jogo Teste", "", 0, "jogo-teste.7z");
    int b = lume_add_avulso("https://example.com/jogo-teste-2.7z", "Jogo Teste 2", "", 0, "jogo-teste-2.7z");
    if (a < 0 || b < 0) { falha("não criou as ROMs de teste"); return; }
    lume_dl_set(a, LUME_DL_FAILED, 1, 0, 0, 1, "Baixado, mas não extraiu: O .7z está corrompido. O .7z ficou em /data/lume/roms/x/jogo-teste.7z");
    lume_dl_set(b, LUME_DL_FAILED, 0, 0, 0, 0, "A rede caiu");
    lume_end_catalog(); app();
    if (strcmp(actionLabel(LUME_ACT_RETRY, a), "Descompactar")) falha("ROM que não extraiu não mostra Descompactar (%s)", actionLabel(LUME_ACT_RETRY, a));
    if (strcmp(actionLabel(LUME_ACT_RETRY, b), "Tentar de novo")) falha("falha de rede mostra %s", actionLabel(LUME_ACT_RETRY, b));
}
static void trocaLista() {
    telaNome = "troca da lista"; std::string n = "{\"DATA\":{"; char b[300];
    for (int i = 0; i < 50; i++) { snprintf(b, sizeof b, "%s\"https://example.com/n%d.t\":{\"name\":\"Novo %d\",\"console\":\"snes\",\"size\":1000}", i ? "," : "", i, i); n += b; } n += "}}";
    for (int t : {(int)TAB_JOGOS, (int)TAB_LOJA, (int)TAB_LIB, (int)TAB_DOWNLOADS}) {
        vai(t); if (t == TAB_JOGOS || t == TAB_LOJA) { ap(LB_OPTIONS); if (!flOn || lume_pode_recarregar()) falha("a lista trocaria com Filtros aberto"); ap(LB_CIRCLE); }
        if (t == TAB_LIB && MODO_EMU) { ap(LB_DOWN, 12); ap(LB_CROSS); espera(500); if (lume_pode_recarregar()) falha("a lista trocaria dentro do modo emulador"); continue; }   // espera a saída
        espera(500); if (!lume_pode_recarregar()) falha("a lista não pode trocar na aba %s", TAB_NAME[t]);
        lume_begin_catalog(); lume_add_feed(n.c_str(), (int)n.size(), LUME_FEED_ROMS); int av = lume_add_avulso("https://example.com/saiu.t", "Saiu da lista", "", 0, "saiu.t"); lume_dl_set(av, LUME_DL_DONE, 1, 0, 0, 1, "");
        lume_end_catalog(); app(); assenta(); lume_render();
        if (tab != t || (t == TAB_JOGOS && nVis < 100) || (nVis && sel >= nVis)) falha("a aba %s ficou desarrumada (%d jogos)", TAB_NAME[t], nVis);
        if (nQueue != 1) falha("o download que saiu da lista sumiu da fila");
        if (t == TAB_LOJA) for (int i = 0; i < nVis; i++) if (games[vis[i]].avulso) falha("item que saiu da lista aparece na Loja");
        while (nQueue) lume_dl_remove(queue[0].game);
    }
}
// Dezenas de milhares de itens: montar, trocar de aba e mandar a tela; as capas saem da memória para um jogo abrir.
static void muitos() {
    telaNome = "muitos itens"; std::string j = "{\"DATA\":{"; char b[400];
    for (int i = 0; i < 60000; i++) { snprintf(b, sizeof b, "%s\"https://example.com/m%d.t\":{\"name\":\"%s %d\",\"console\":\"%s\",\"size\":%d}", i ? "," : "", i, TIT[i % 24], i, PASTAS[i % 13], 100000 + i); j += b; }
    j += "}}"; vai(TAB_DOWNLOADS); jogosComecou = false; jogoFiltro = -1; tabFilter[TAB_JOGOS] = 0; lume_begin_catalog(); lume_add_feed(j.c_str(), (int)j.size(), LUME_FEED_ROMS); lume_end_catalog(); contagem(1500); if (nGames < 60000) falha("só entraram %d", nGames);
    vai(TAB_JOGOS); assenta(); if (loadedSys == LUME_SYS_MAX) falha("biblioteca grande leu tudo ao abrir"); if (!nVis) falha("biblioteca grande abriu vazia"); lume_setting_set("fundo", 0); lume_render(); confere(); lume_setting_set("fundo", 1);
    vai(TAB_LOJA); assenta(); double a = agora(); lume_tick(16); lume_render(); a = agora() - a; if (a > 400) falha("um quadro com 60 mil itens levou %.0f ms", a);
    if (imgBytes > 60u << 20) falha("%d MB de imagens na memória", (int)(imgBytes >> 20)); lume_prepare_for_game(); if (arteBytes || nNaRam) falha("sobraram capas na memória ao abrir um jogo");
}

// ---------------------------------------------------------------- tempo de cada quadro
static double LIM = 4; static bool frio = false;
static void relata(const char* n, std::vector<double>& t, double px) {
    std::sort(t.begin(), t.end()); double med = t[t.size() / 2]; bool r = med > LIM; falhas += r;
    printf("%-24s mediana %5.2f   p99 %5.2f   pior %5.2f ms   pintou %4.1f%% da tela%s\n", n, med, t[t.size() * 99 / 100], t.back(), px, r ? "   ACIMA DO LIMITE" : "");
}
static void mede(const char* n, int cada, std::function<void()> passo, int quadros) {
    std::vector<double> t; long long px = 0;
    for (int i = 0; i < quadros; i++) { if (passo && i % cada == 0) passo(); lume_tick(16); app(); if (i % 24 == 23) capas(); double a = agora(); lume_render(); t.push_back(agora() - a); px += sujoPx; }
    relata(n, t, 100. * px / quadros / (SW * SH));
}
static void tempos() {
    if (getenv("LUME_LIMITE_MS")) LIM = atof(getenv("LUME_LIMITE_MS"));
    monta(SW); contagem(60); auto toca = [](int b) { lume_button(b, 1); lume_button(b, 0); }; int d = 0;
    vai(TAB_JOGOS); if (zone != Z_GRID) ap(LB_DOWN); assenta(); mede("estante parada", 1, nullptr, 300); mede("estante andando", 8, [&] { toca(LB_RIGHT); }, 400);
    lume_setting_set("vista", 1); assenta(); mede("grade: foco andando", 8, [&] { toca(d++ / 5 % 2 ? LB_LEFT : LB_RIGHT); }, 300); mede("grade: rolando", 8, [&] { toca(d++ / 30 % 2 ? LB_UP : LB_DOWN); }, 400); lume_setting_set("vista", 0); assenta();
    mede("troca de aba", 24, [&] { toca(LB_R1); }, 480); vai(TAB_JOGOS); assenta(); if (zone != Z_GRID) ap(LB_DOWN); mede("janela abrindo", 16, [&] { toca(actMenu ? LB_CIRCLE : LB_TRIANGLE); }, 320); if (actMenu) toca(LB_CIRCLE);
    vai(TAB_LOJA); assenta(); mede("painel Filtros", 18, [&] { toca(flOn ? LB_CIRCLE : LB_OPTIONS); }, 360); if (flOn) toca(LB_CIRCLE); vai(TAB_SETTINGS); assenta(); mede("Ajustes rolando", 8, [&] { toca(d++ / 20 % 2 ? LB_UP : LB_DOWN); }, 320); vai(TAB_LIB); assenta(); mede("Emuladores rolando", 12, [&] { toca(d++ / 3 % 2 ? LB_UP : LB_DOWN); }, 360);
    auto v = jogoTela(); LumeMenuItem it[2] = {{"Continuar", "", LMI_CONTINUAR, 0, 0}, {"Sair do jogo", "", LMI_SAIR, 0, 1}}; LumeMenu m; memset(&m, 0, sizeof m); m.titulo = "Teste"; m.sub = ""; m.itens = it; m.n = 2; m.fundo = v.data(); m.fundoId = 1;
    std::vector<double> t; lume_menu_begin(); for (int i = 0; i <= 100; i++) { m.entra = i / 100.f; double a = agora(); lume_draw_game_menu(&m); t.push_back(agora() - a); } relata("menu do jogo entrando", t, 0);
}
int main(int c, char** v) {
    if (c < 4) return 2;
    SW = atoi(v[1]); IMG = v[2]; modo = !strcmp(v[3], "fotos") ? FOTOS : !strcmp(v[3], "tempo") ? TEMPO : CONFERE; if (c > 4) PASTA = v[4];
    if (modo == TEMPO) tempos(); else { todas(); if (modo == CONFERE) { navega(); trocaLista(); muitos(); emuOpcoes(); descompactar(); } }
    if (falhas) printf("%d falhas\n", falhas); else printf("ok: %d telas\n", nTelas);
    return falhas ? 1 : 0;
}
