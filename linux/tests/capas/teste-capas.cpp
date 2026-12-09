// Capas no Bartop e no PS4 (lume_capas_rede.h) e o que fazer com a ROM baixada. Dados inventados.
#include <stdio.h>
#include <string>
#include "lume_capas_rede.h"
#include "lume_rom_fonte.h"
static void u32(std::string& s, uint32_t v) { for (int i = 0; i < 4; i++) s += (char)(v >> (8 * i)); }
int main(int, char** a) {
    // falhas: a espera cresce, respeita o Retry-After e continua depois de fechar o app (outro objeto lendo o mesmo arquivo)
    std::string arq = std::string(a[1]) + "/falhas.bin"; remove(arq.c_str());
    const int64_t t = 1000000, dia = 86400; static LumeCapaFalhas f, g, h; f.abre(arq.c_str());
    lume_capa_falhou(&f, 1, 404, 0, t, true); lume_capa_falhou(&f, 2, 503, 3600, t, true); lume_capa_falhou(&f, 3, 0, 0, t, false);
    g.abre(arq.c_str());
    printf("espera=%d%d%d%d\n", lume_capa_espera(&g, 1, t + 6 * dia), lume_capa_espera(&g, 1, t + 8 * dia), lume_capa_espera(&g, 2, t + 3000), lume_capa_espera(&g, 2, t + 3700));
    printf("semrede=%d%d\n", lume_capa_espera(&f, 3, t + 60), lume_capa_espera(&g, 3, t + 60));   // falta de internet não vira anotação
    lume_capa_falhou(&g, 1, 404, 0, t + 8 * dia, true); h.abre(arq.c_str());
    printf("cresce=%d%d\n", lume_capa_espera(&h, 1, t + 21 * dia), lume_capa_espera(&h, 1, t + 23 * dia));
    lume_capa_chegou(&h, 1); printf("chegou=%d\n", lume_capa_espera(&h, 1, t + 9 * dia));
    FILE* x = fopen(arq.c_str(), "ab"); fwrite("cortado", 1, 7, x); fclose(x);   // desligou no meio da gravação
    static LumeCapaFalhas c; c.abre(arq.c_str()); printf("cortado=%d%d\n", lume_capa_espera(&c, 2, t + 3000), c.n);
    // (chaves: título, arquivo, endereço da capa) dois pacotes: o do dono (chave 7) vence o do app (chaves 7 e 9); sem o do dono, vale o do app
    std::string d1, d2; u32(d1, 7); u32(d1, 0); u32(d1, 100); u32(d1, 1);
    u32(d2, 7); u32(d2, 0); u32(d2, 200); u32(d2, 1); u32(d2, 9); u32(d2, 0); u32(d2, 300); u32(d2, 1);
    LumeCapasPacote pac[2] = {{"dono", (uint8_t*)&d1[0], 1}, {"app", (uint8_t*)&d2[0], 2}};
    uint64_t titulo[3] = {7, 9}, arquivo[3] = {9, 7}, so9[3] = {0, 0, 9}, nada[3] = {5, 0, 6}; uint32_t o = 0, s = 0;
    int r1 = lume_capas_escolhe(pac, 2, titulo, &o, &s), o1 = (int)o, r2 = lume_capas_escolhe(pac, 2, arquivo, &o, &s), o2 = (int)o, r3 = lume_capas_escolhe(pac, 2, so9, &o, &s), o3 = (int)o;
    pac[0].tab = nullptr; int r4 = lume_capas_escolhe(pac, 2, titulo, &o, &s), o4 = (int)o;
    printf("pacotes=%d:%d %d:%d %d:%d %d:%d %d\n", r1, o1, r2, o2, r3, o3, r4, o4, lume_capas_escolhe(pac, 2, nada, &o, &s));
    // aceita, fliperama, regra "zip_rom"
    printf("destinos=%d%d%d%d%d%d%d%d%d%d\n",
           lume_rom_destino("/r/snes/a.zip", 1, 0, 0), lume_rom_destino("/r/ps1/a.zip", 0, 0, 0), lume_rom_destino("/r/ps2/a.7z", 0, 0, 0), lume_rom_destino("/r/ps2/A.7Z", 0, 0, 1),
           lume_rom_destino("/r/ps2/a.rar", 0, 0, 0), lume_rom_destino("/r/snes/a.zip", 1, 0, 1), lume_rom_destino("/r/ps1/a.zip", 0, 0, 2), lume_rom_destino("/r/arcade/a.zip", 1, 1, 1),
           lume_rom_destino("/r/fbneo/a.7z", 1, 1, 0), lume_rom_destino("/r/ps.1/semponto", 0, 0, 0));
}
