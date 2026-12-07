// Menu do Lume numa tela 4:3 (1440x1080) e a janela do Wi-Fi: anda por todas as abas sem desenhar fora da imagem (o teste
// compila com o AddressSanitizer), digita uma senha e confere o que chega ao app. Redes e jogos inventados.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lume_core.h"
void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }
static void ap(int b, int n = 1) { while (n--) { lume_tick(400); lume_button(b, 1); lume_button(b, 0); lume_render(); } }
static int acao() { int g, a, r = -1; while ((a = lume_take_action(&g)) != 0) if (a == LUME_ACT_WIFI) r = g; return r; }
static int energia() { int g, a, r = -1; while ((a = lume_take_action(&g)) != 0) if (a == LUME_ACT_ENERGIA) r = g; return r; }
static int ctl() { int g, a, r = -1; while ((a = lume_take_action(&g)) != 0) if (a == LUME_ACT_CONTROLES) r = g; return r; }
// Última coluna pintada pelo painel da direita (borda rosa/roxa), na linha y
static int borda(int W, int y) { const uint32_t* f = lume_render() + y * W; int u = 0; for (int x = 0; x < W; x++) if ((f[x] >> 16 & 255) > 90 && (f[x] & 255) > 150) u = x; return u; }
int main(void) {
    const int W = 1440;
    lume_init(W, 1080); printf("largura=%d\n", lume_screen_width());
    for (int s = 0; s < 12; s++) { static char n[12][12]; snprintf(n[s], 12, "teste%d", s); lume_register_system(s, n[s], n[s], n[s], 0x3366ff, "Core", n[s]); }
    lume_begin_catalog();
    const char* l = "{\"DATA\":{\"https://example.com/1.t\":{\"name\":\"Alfa\",\"console\":\"teste1\"},\"https://example.com/2.t\":{\"name\":\"Beta\",\"console\":\"teste1\"}}}";
    lume_add_feed(l, (int)strlen(l), LUME_FEED_ROMS); lume_end_catalog();
    for (int s = 0; s < 12; s++) lume_set_system_count(s, s);
    int b = borda(W, 600); printf("painel_na_tela=%d\n", b > W - 90 && b < W - 40);
    for (int g = 0; g < 3; g++) { lume_setting_set("grid", g); for (int i = 0; i < 5; i++) { ap(LB_DOWN, 2); ap(LB_RIGHT, 8); ap(LB_R1); } }
    acao(); ap(LB_L1);                                        // da Loja para Configurações
    ap(LB_RIGHT); ap(LB_DOWN, 12); ap(LB_CROSS);              // a última linha da direita é Reiniciar ou desligar
    ap(LB_CROSS); printf("energia_sem_ler=%d\n", energia());          // começa em Cancelar
    ap(LB_CROSS); ap(LB_UP); ap(LB_CIRCLE); printf("energia_bola=%d\n", energia());
    ap(LB_CROSS); ap(LB_UP); ap(LB_CROSS); printf("desligar=%d\n", energia());
    ap(LB_CROSS); ap(LB_UP, 5); ap(LB_CROSS); printf("reiniciar=%d\n", energia());
    ap(LB_UP); ap(LB_CROSS);                                  // acima dela, o Wi-Fi
    printf("abriu=%d pedido=%d\n", lume_wifi_ui_aberta(), acao());
    ap(LB_CROSS); printf("procurando=%d\n", acao());          // enquanto procura, Cruz não faz nada
    lume_wifi_ui_comeco();
    lume_wifi_ui_rede("wifi_a_01_managed_psk", "Casa", 90, 1, 0, 0); lume_wifi_ui_rede("wifi_a_02_managed_none", "Aberta", 50, 0, 0, 0);
    lume_wifi_ui_rede("wifi_a_03_managed_psk", "Salva", 30, 1, 1, 0); lume_wifi_ui_rede("wifi_a_04_managed_wep", "Antiga", 5, 2, 0, 0);
    lume_wifi_ui_pronto("pronto");
    ap(LB_CROSS); ap(LB_CROSS, 3); ap(LB_OPTIONS); printf("curta=%d\n", acao());
    ap(LB_L1); ap(LB_RIGHT); ap(LB_CROSS, 2); ap(LB_R1); ap(LB_CROSS, 4); ap(LB_SQUARE);
    ap(LB_DOWN, 4); ap(LB_RIGHT); ap(LB_CROSS); ap(LB_OPTIONS);
    int a = acao(); printf("conectar=%d %s %s senha=%s\n", a, lume_wifi_ui_id(), lume_wifi_ui_nome(), lume_wifi_ui_senha());
    lume_wifi_ui_pronto("falhou");
    ap(LB_DOWN); ap(LB_CROSS); a = acao(); printf("aberta=%d %s senha=[%s]\n", a, lume_wifi_ui_id(), lume_wifi_ui_senha()); lume_wifi_ui_pronto("");
    ap(LB_DOWN); ap(LB_CROSS); a = acao(); printf("salva=%d %s\n", a, lume_wifi_ui_id()); lume_wifi_ui_pronto("");
    ap(LB_TRIANGLE); printf("esquecer=%d\n", acao()); lume_wifi_ui_pronto("");
    ap(LB_DOWN); ap(LB_CROSS); printf("antiga=%d\n", acao());
    ap(LB_CIRCLE); a = acao(); printf("fechou=%d %d\n", lume_wifi_ui_aberta(), a);
    // Controles sem fio: a linha de cima. Abrir já procura; o que está ligado não pode ser esquecido
    ap(LB_UP); ap(LB_CROSS); printf("controles=%d pedido=%d\n", lume_controles_ui_aberta(), ctl());
    lume_controles_ui_comeco(); lume_controles_ui_um("AA:BB:CC:00:00:01", "Controle de PS4", 1, 45); lume_controles_ui_um("AA:BB:CC:00:00:02", "Controle de PS4", 0, -1); lume_controles_ui_fim(1);
    ap(LB_CROSS); ap(LB_TRIANGLE); printf("ctl_procurando=%d\n", ctl());
    lume_controles_ui_pronto("pronto");
    ap(LB_TRIANGLE); printf("ctl_ligado=%d\n", ctl());
    ap(LB_DOWN, 3); ap(LB_TRIANGLE); a = ctl(); printf("ctl_esquecer=%d %s\n", a, lume_controles_ui_id()); lume_controles_ui_pronto("");
    ap(LB_CROSS); printf("ctl_de_novo=%d\n", ctl());
    ap(LB_CIRCLE); a = ctl(); printf("ctl_fechou=%d %d\n", lume_controles_ui_aberta(), a);
    ap(LB_CROSS); printf("ctl_reabriu=%d pedido=%d\n", lume_controles_ui_aberta(), ctl()); ap(LB_CIRCLE);   // ainda procurando: não pede outra vez
    lume_account_prompt(1); ap(LB_TRIANGLE); printf("pela_conta=%d\n", lume_wifi_ui_aberta());   // sem internet e sem conta
    return 0;
}
