// Capas no Bartop e o que fazer com a ROM baixada. Dados inventados.
#include <stdio.h>
#include <string>
#include "lume_capas_rede.h"
#include "lume_rom_fonte.h"
static void u32(std::string& s, uint32_t v) { for (int i = 0; i < 4; i++) s += (char)(v >> (8 * i)); }
static int inteiro(const std::string& s) { return lume_capas_inteiro((const uint8_t*)s.data(), (long long)s.size()); }
int main() {
    char d[100];
    lume_capas_digest(R"({"name":"Capas","assets":[{"name":"banco.tar","digest":"sha256:000000000000"},{"name":"capas.pak","uploader":{"login":"x"},"digest": "sha256:aaaabbbbcccc"},{"name":"z"}]})", d, sizeof d);
    printf("digest=%s\n", d);
    printf("outro=%d\n", lume_capas_digest(R"([{"name":"capas.pak","size":1},{"name":"z","digest":"sha256:000000000000"}])", d, sizeof d));
    printf("vazio=%d\n", lume_capas_digest("", d, sizeof d));
    std::string p = "LCP1"; u32(p, 1); u32(p, 0); u32(p, 0); u32(p, 7); u32(p, 0); u32(p, 32); u32(p, 100); p += std::string(100, 'x');
    printf("inteiro=%d\ncortado=%d\nlixo=%d\n", inteiro(p), inteiro(p.substr(0, 90)), inteiro("<html>pagina de erro</html>"));
    static LumeCapaFalhas f; lume_capa_falhou(&f, 1234, 5000);
    printf("espera=%d\noutra=%d\ndepois=%d\n", lume_capa_espera(&f, 1234, 9000), lume_capa_espera(&f, 1234 + 4096, 9000), lume_capa_espera(&f, 1234, 5000 + LUME_CAPA_ESPERA + 5));
    // (chaves: título, arquivo, endereço da capa) dois pacotes: o do dono (chave 7) vence o da internet (chaves 7 e 9); sem o do dono, vale o da internet
    std::string d1, d2; u32(d1, 7); u32(d1, 0); u32(d1, 100); u32(d1, 1);
    u32(d2, 7); u32(d2, 0); u32(d2, 200); u32(d2, 1); u32(d2, 9); u32(d2, 0); u32(d2, 300); u32(d2, 1);
    LumeCapasPacote pac[2] = {{"dono", (uint8_t*)&d1[0], 1}, {"internet", (uint8_t*)&d2[0], 2}};
    uint64_t titulo[3] = {7, 9}, arquivo[3] = {9, 7}, so9[3] = {0, 0, 9}, nada[3] = {5, 0, 6}; uint32_t o = 0, t = 0;
    int r1 = lume_capas_escolhe(pac, 2, titulo, &o, &t), o1 = (int)o, r2 = lume_capas_escolhe(pac, 2, arquivo, &o, &t), o2 = (int)o, r3 = lume_capas_escolhe(pac, 2, so9, &o, &t), o3 = (int)o;
    pac[0].tab = nullptr; int r4 = lume_capas_escolhe(pac, 2, titulo, &o, &t), o4 = (int)o;
    printf("pacotes=%d:%d %d:%d %d:%d %d:%d %d\n", r1, o1, r2, o2, r3, o3, r4, o4, lume_capas_escolhe(pac, 2, nada, &o, &t));
    // aceita, fliperama, regra "zip_rom"
    printf("destinos=%d%d%d%d%d%d%d%d%d%d\n",
           lume_rom_destino("/r/snes/a.zip", 1, 0, 0), lume_rom_destino("/r/ps1/a.zip", 0, 0, 0), lume_rom_destino("/r/ps2/a.7z", 0, 0, 0), lume_rom_destino("/r/ps2/A.7Z", 0, 0, 1),
           lume_rom_destino("/r/ps2/a.rar", 0, 0, 0), lume_rom_destino("/r/snes/a.zip", 1, 0, 1), lume_rom_destino("/r/ps1/a.zip", 0, 0, 2), lume_rom_destino("/r/arcade/a.zip", 1, 1, 1),
           lume_rom_destino("/r/fbneo/a.7z", 1, 1, 0), lume_rom_destino("/r/ps.1/semponto", 0, 0, 0));
}
