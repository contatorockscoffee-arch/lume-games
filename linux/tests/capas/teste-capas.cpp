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
    // aceita, fliperama, regra "zip_rom"
    printf("destinos=%d%d%d%d%d%d%d%d%d%d\n",
           lume_rom_destino("/r/snes/a.zip", 1, 0, 0), lume_rom_destino("/r/ps1/a.zip", 0, 0, 0), lume_rom_destino("/r/ps2/a.7z", 0, 0, 0), lume_rom_destino("/r/ps2/A.7Z", 0, 0, 1),
           lume_rom_destino("/r/ps2/a.rar", 0, 0, 0), lume_rom_destino("/r/snes/a.zip", 1, 0, 1), lume_rom_destino("/r/ps1/a.zip", 0, 0, 2), lume_rom_destino("/r/arcade/a.zip", 1, 1, 1),
           lume_rom_destino("/r/fbneo/a.7z", 1, 1, 0), lume_rom_destino("/r/ps.1/semponto", 0, 0, 0));
}
