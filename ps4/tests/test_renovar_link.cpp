// 2.6.4: renovação de link vencido no PS4/Bartop, com listas e links inventados (example.com, CUSA9xxxx).
// Confere: quais links podem ser renovados, quais códigos HTTP pedem link novo, a busca do mesmo item
// (código do título, nome, URL antiga) em jogo, DLC, atualização e ROM, item não achado, várias fontes
// para o mesmo código e o .part.src trocado para a URL nova com o .part preservado.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lume_core.h"
#include "lume_dlguard.h"
void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }
static int falhas = 0;
static int consoleTeste(const char* c, const char*) { return !strcmp(c, "megateste") ? 1 : !strcmp(c, "snesteste") ? 2 : -1; }
static void confere(bool ok, const char* o) { if (!ok) { printf("FALHA: %s\n", o); falhas++; } }
static bool acha(const char* lista, const char* id, const char* nome, const char* velha, const char* esperada) {
    char u[300] = ""; int r = lume_feed_find_url(lista, (int)strlen(lista), id, nome, velha, u, sizeof u);
    return esperada ? (r && !strcmp(u, esperada)) : !r;
}
int main(int argc, char** argv) {
    // 1) quais links podem ser renovados
    confere(lume_renova_pode("https://example.com/jogo.pkg?t=1"), "https é renovável");
    confere(lume_renova_pode("http://example.com/rom.zip"), "http é renovável");
    confere(!lume_renova_pode("magnet:?xt=urn:btih:0000000000000000000000000000000000000000"), "magnet não é renovado");
    confere(!lume_renova_pode("https://example.com/jogo.torrent"), ".torrent não é renovado");
    confere(!lume_renova_pode("/data/lume/jogo.torrent"), "arquivo .torrent não é renovado");
    confere(!lume_renova_pode("ftp://example.com/jogo.pkg"), "ftp não é renovado");
    // 2) códigos que pedem link novo
    confere(lume_renova_codigo(0, 410, "") == 410, "410 renova");
    confere(lume_renova_codigo(403, 0, "") == 403 && lume_renova_codigo(0, 0, "example.com: HTTP 401") == 401 && lume_renova_codigo(0, 0, "HTTP 404; parcial preservado") == 404, "401/403/404 renovam");
    confere(!lume_renova_codigo(200, 0, "") && !lume_renova_codigo(0, 500, "HTTP 503") && !lume_renova_codigo(0, 0, "Velocidade baixa"), "link válido ou erro do servidor não renova");
    // 3) mesmo item nas listas: jogo, DLC, atualização (pelo código) e ROM (pelo nome do arquivo)
    const char jogos[] = R"J({"version":1,"items":[{"id":"CUSA90001","title":"Jogo Teste","url":"https://example.com/jogo-novo.pkg"}]})J";
    const char dlc[] = R"J({"version":1,"items":[{"id":"CUSA90002","title":"Jogo Teste DLC","url":"https://example.com/dlc-novo.pkg"}]})J";
    const char patch[] = R"J({"version":1,"items":[{"id":"CUSA90003","title":"Jogo Teste Atualização","url":"https://example.com/patch-novo.pkg"}]})J";
    const char roms[] = R"J({"DATA":{"https://example.com/rom-nova.zip":{"name":"Jogo Teste (USA).zip","console":"testa"}}})J";
    confere(acha(jogos, "CUSA90001", "Outro nome", "https://example.com/jogo-velho.pkg", "https://example.com/jogo-novo.pkg"), "jogo achado pelo código");
    confere(acha(dlc, "CUSA90002", "Jogo Teste DLC", "https://example.com/dlc-velho.pkg", "https://example.com/dlc-novo.pkg"), "DLC achada pelo código");
    confere(acha(patch, "CUSA90003", "", "https://example.com/patch-velho.pkg", "https://example.com/patch-novo.pkg"), "atualização achada pelo código");
    confere(acha(roms, "", "Jogo Teste (USA).zip", "https://example.com/rom-velha.zip", "https://example.com/rom-nova.zip"), "ROM achada pelo nome do arquivo");
    confere(acha(jogos, "", "Jogo Teste", "https://example.com/x.pkg", "https://example.com/jogo-novo.pkg"), "sem código: achado pelo nome");
    const char pelaUrl[] = R"J({"version":1,"items":[{"title":"Nome Diferente","url":"https://example.com/mesma.pkg"}]})J";
    confere(acha(pelaUrl, "", "Jogo Teste", "https://example.com/mesma.pkg", "https://example.com/mesma.pkg"), "achado pela URL antiga");
    // 4) não achado: código de outro jogo, sem cair no nome
    confere(acha(jogos, "CUSA99999", "Jogo Teste", "https://example.com/v.pkg", nullptr), "outro código não acha pelo nome");
    confere(acha(roms, "", "Jogo Teste (Japan).zip", "https://example.com/v.zip", nullptr), "ROM de outra região não é achada");
    // 5) várias fontes com o mesmo código: a que ainda traz a URL velha é pulada, vale a próxima com URL nova
    const char* fontes[2] = {R"J({"version":1,"items":[{"id":"CUSA90001","title":"Jogo Teste","url":"https://example.com/jogo-velho.pkg"}]})J", jogos};
    char u[300] = ""; const char* velha = "https://example.com/jogo-velho.pkg"; bool achou = false;
    for (int i = 0; i < 2 && !achou; i++) achou = lume_feed_find_url(fontes[i], (int)strlen(fontes[i]), "CUSA90001", "Jogo Teste", velha, u, sizeof u) && strcmp(u, velha);
    confere(achou && !strcmp(u, "https://example.com/jogo-novo.pkg"), "várias fontes: a URL nova vence");
    // 6) .part.src passa para a URL nova e o .part continua: a retomada usa a URL nova com Range
    if (argc > 1) {
        char part[300], src[300]; snprintf(part, sizeof part, "%s/Jogo Teste.pkg.part", argv[1]);
        FILE* f = fopen(part, "wb"); fputs("12345", f); fclose(f);
        lume_src_write(part, "https://example.com/jogo-velho.pkg");
        lume_src_write(part, "https://example.com/jogo-novo.pkg");   // o que refreshExpiringUrl faz
        lume_src_choose(part, 1, "https://example.com/jogo-velho.pkg", src, sizeof src);
        f = fopen(part, "rb"); char b[8] = ""; size_t n = f ? fread(b, 1, 7, f) : 0; if (f) fclose(f);
        confere(!strcmp(src, "https://example.com/jogo-novo.pkg") && n == 5, "parcial preservado e retomado na URL nova");
    }
    // 7) ROM com o mesmo nome em dois consoles: vale só a do console do download
    lume_set_rom_resolver(consoleTeste);
    const char doisConsoles[] = R"J({"DATA":{"https://example.com/mega.zip":{"name":"Jogo Teste (USA).zip","console":"megateste"},"https://example.com/snes.zip":{"name":"Jogo Teste (USA).zip","console":"snesteste"}}})J";
    const char soOutro[] = R"J({"DATA":{"https://example.com/mega.zip":{"name":"Jogo Teste (USA).zip","console":"megateste"}}})J";
    u[0] = 0; int r7 = lume_feed_find_rom_url(doisConsoles, (int)strlen(doisConsoles), "Jogo Teste (USA).zip", 2, "https://example.com/velha.zip", u, sizeof u);
    confere(r7 && !strcmp(u, "https://example.com/snes.zip"), "ROM de dois consoles: vem a do console certo");
    u[0] = 0; r7 = lume_feed_find_rom_url(soOutro, (int)strlen(soOutro), "Jogo Teste (USA).zip", 2, "https://example.com/velha.zip", u, sizeof u);
    confere(!r7, "ROM só de outro console: não é usada");
    u[0] = 0; r7 = lume_feed_find_rom_url(soOutro, (int)strlen(soOutro), "Jogo Teste (USA).zip", 1, "https://example.com/velha.zip", u, sizeof u);
    confere(r7 && !strcmp(u, "https://example.com/mega.zip"), "ROM do mesmo console: achada");
    lume_set_rom_resolver(nullptr);
    if (!falhas) printf("ok\n");
    return falhas ? 1 : 0;
}
