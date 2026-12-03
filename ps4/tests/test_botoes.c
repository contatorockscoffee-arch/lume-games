// Teste dos botões configuráveis dos emuladores (2.4.8) no PC, com dados inventados.
// Compilar: clang ps4/tests/test_botoes.c -I ps4/SDL2 -o test_botoes && ./test_botoes
#include "lume_botoes.h"
#include <stdlib.h>

static int falhas = 0;
#define CONFERE(c, msg) do { if (!(c)) { printf("FALHOU: %s\n", msg); falhas++; } } while (0)

// Bits inventados para os 12 botões físicos (no PS4 são os ORBIS_PAD_BUTTON_*).
static const uint32_t BITS[BT_NPHYS] = {1u << 0, 1u << 1, 1u << 2, 1u << 3, 1u << 4, 1u << 5, 1u << 6, 1u << 7, 1u << 8, 1u << 9, 1u << 10, 1u << 11, 0};
#define RB (1u << 0)   // RETRO_DEVICE_ID_JOYPAD_B
#define RA (1u << 8)   // RETRO_DEVICE_ID_JOYPAD_A
#define RY (1u << 1)
#define RSTART (1u << 3)

int main(void) {
    static LumeBotoes b; int m[BT_NFUNC];

    // 1) padrão de sempre: Cruz = B, Bola = A, Options = Start
    lume_bt_init(&b); lume_bt_effective(&b, "snes", m);
    CONFERE(lume_bt_mask(m, BITS[BT_CRUZ], BITS) == RB, "padrão: Cruz manda B");
    CONFERE(lume_bt_mask(m, BITS[BT_BOLA], BITS) == RA, "padrão: Bola manda A");
    CONFERE(lume_bt_mask(m, BITS[BT_OPTIONS], BITS) == RSTART, "padrão: Options manda Start");

    // 2) o pedido do usuário: inverter (Cruz faz o que a Bola fazia e vice-versa), para todos os consoles
    lume_bt_swap_phys(&b, NULL, BT_CRUZ, BT_BOLA);
    lume_bt_effective(&b, "snes", m);
    CONFERE(lume_bt_mask(m, BITS[BT_CRUZ], BITS) == RA, "invertido: Cruz manda A");
    CONFERE(lume_bt_mask(m, BITS[BT_BOLA], BITS) == RB, "invertido: Bola manda B");
    CONFERE(lume_bt_mask(m, BITS[BT_QUADRADO], BITS) == RY, "invertido: Quadrado continua Y");
    lume_bt_effective(&b, "megadrive", m);
    CONFERE(lume_bt_mask(m, BITS[BT_CRUZ], BITS) == RA, "geral vale para os outros consoles");

    // 3) troca função a função (esquerda/direita no menu) só neste console; o resto segue a geral
    lume_bt_init(&b);
    lume_bt_set(&b, "snes", BT_B, BT_BOLA);
    lume_bt_effective(&b, "snes", m);
    CONFERE(m[BT_B] == BT_BOLA && m[BT_A] == BT_BOLA, "trocar uma função não mexe nas outras");
    CONFERE(lume_bt_conflict(m, BT_B) == BT_A, "o menu avisa que B e A estão no mesmo botão");
    lume_bt_set(&b, "snes", BT_A, BT_CRUZ);
    lume_bt_effective(&b, "snes", m);
    CONFERE(lume_bt_conflict(m, BT_B) < 0, "sem aviso depois de trocar as duas");
    CONFERE(lume_bt_mask(m, BITS[BT_CRUZ] | BITS[BT_BOLA], BITS) == (RA | RB), "dois botões juntos funcionam");
    lume_bt_effective(&b, "nes", m);
    CONFERE(m[BT_B] == BT_CRUZ, "outro console não pega a troca do snes");
    lume_bt_cycle(&b, "snes", BT_START, 1);
    lume_bt_effective(&b, "snes", m);
    CONFERE(m[BT_START] == BT_TOUCHPAD, "direita no Start vai para o próximo botão");
    lume_bt_cycle(&b, "snes", BT_SELECT, 1); lume_bt_cycle(&b, "snes", BT_SELECT, 1);
    lume_bt_effective(&b, "snes", m);
    CONFERE(m[BT_SELECT] == BT_CRUZ, "a volta passa por Nenhum e recomeça em Cruz");
    lume_bt_set(&b, "snes", BT_L, BT_NENHUM);
    lume_bt_effective(&b, "snes", m);
    CONFERE(lume_bt_mask(m, BITS[BT_L1], BITS) == 0, "função em Nenhum não dispara");

    // 4) camada do console parte do que valia (geral), e console vence a geral
    lume_bt_init(&b);
    lume_bt_swap_phys(&b, NULL, BT_CRUZ, BT_BOLA);
    lume_bt_set(&b, "ps1", BT_Y, BT_TRIANGULO);
    lume_bt_effective(&b, "ps1", m);
    CONFERE(m[BT_B] == BT_BOLA && m[BT_Y] == BT_TRIANGULO, "console começa da geral e muda só o que pediu");

    // 5) salvo entre aberturas: dump -> load dá o mesmo resultado
    char txt[8192]; int n = lume_bt_dump(&b, txt, sizeof txt);
    CONFERE(n > 0 && strstr(txt, "geral.B=bola\n") && strstr(txt, "ps1.Y=triangulo\n"), "arquivo tem as escolhas");
    static LumeBotoes c; lume_bt_load(&c, txt, n);
    int m2[BT_NFUNC]; lume_bt_effective(&b, "ps1", m); lume_bt_effective(&c, "ps1", m2);
    CONFERE(!memcmp(m, m2, sizeof m), "abrir de novo dá o mesmo mapa (ps1)");
    lume_bt_effective(&b, "gba", m); lume_bt_effective(&c, "gba", m2);
    CONFERE(!memcmp(m, m2, sizeof m), "abrir de novo dá o mesmo mapa (geral)");

    // 6) restaurar padrão: console volta à geral; geral volta ao padrão do Lume; arquivo fica vazio
    lume_bt_reset(&b, "ps1");
    lume_bt_effective(&b, "ps1", m);
    CONFERE(m[BT_B] == BT_BOLA && m[BT_Y] == BT_QUADRADO, "restaurar no console volta à geral");
    lume_bt_reset(&b, NULL);
    lume_bt_effective(&b, "ps1", m);
    int d[BT_NFUNC]; lume_bt_default(d);
    CONFERE(!memcmp(m, d, sizeof m), "restaurar a geral volta ao padrão");
    CONFERE(lume_bt_dump(&b, txt, sizeof txt) == 0, "tudo no padrão: nada a salvar");

    // 7) arquivo estragado ou de mão: linha ruim é ignorada, \r do Windows aceito
    const char* sujo = "lixo\ngeral.A=cruz\r\ngeral.ZZ=bola\nsnes.B=voador\n.B=cruz\nSNES.START=l1\n";
    lume_bt_load(&c, sujo, (int)strlen(sujo));
    lume_bt_effective(&c, "snes", m);
    CONFERE(m[BT_START] == BT_L1, "nome do console sem diferença de maiúscula");
    lume_bt_effective(&c, "nes", m);
    CONFERE(m[BT_A] == BT_CRUZ && m[BT_B] == BT_CRUZ, "linha válida aplicada, inválidas ignoradas");

    // 8) muitos consoles não estouram a tabela
    lume_bt_init(&b);
    for (int i = 0; i < BT_MAXCON + 5; i++) { char k[16]; snprintf(k, sizeof k, "console%d", i); lume_bt_set(&b, k, BT_A, BT_L1); }
    CONFERE(b.nc == BT_MAXCON, "limite de consoles respeitado");

    if (falhas) { printf("test_botoes: %d falha(s)\n", falhas); return 1; }
    printf("test_botoes: ok\n");
    return 0;
}
