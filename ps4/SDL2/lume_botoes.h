// 2.4.8: botões dos emuladores configuráveis (menu do jogo > "Botões do controle").
//
// Cada função do controle do libretro (B, A, Y, X, L, R, L2, R2, L3, R3, Start, Select) pode ir para
// qualquer botão do controle do PS4. Duas camadas por cima do padrão:
//   - "geral": vale para todos os consoles;
//   - por console (pasta do console, ex. "snes"): vale só para ele e vence a geral.
// "Restaurar padrão" apaga a camada (o console volta à geral; a geral volta ao padrão do Lume).
// O direcional e o analógico esquerdo (que também vale como direcional) não mudam.
//
// Arquivo /data/lume-retro/botoes.txt, uma linha por função: "geral.B=bola", "snes.A=cruz".
//
// Funções puras em C (sem SDL/PS4) para o teste rodar no PC: ps4/tests/test_botoes.c,
// em .github/workflows/testes-ps4.yml e no passo de testes de .github/workflows/ps4.yml.
#ifndef LUME_BOTOES_H
#define LUME_BOTOES_H
#include <stdint.h>
#include <stdio.h>
#include <string.h>

// Funções (o que o jogo recebe). A ordem é a dos menus.
enum { BT_B, BT_A, BT_Y, BT_X, BT_L, BT_R, BT_L2, BT_R2, BT_L3, BT_R3, BT_START, BT_SELECT, BT_NFUNC };
// Botões físicos do PS4. O padrão do Lume é função i -> botão i (Cruz = B, Bola = A...).
enum { BT_CRUZ, BT_BOLA, BT_QUADRADO, BT_TRIANGULO, BT_L1, BT_R1, BT_PL2, BT_PR2, BT_PL3, BT_PR3, BT_OPTIONS, BT_TOUCHPAD, BT_NENHUM, BT_NPHYS };
#define BT_MAXCON 48

// RETRO_DEVICE_ID_JOYPAD_* de cada função (libretro.h): B 0, Y 1, SELECT 2, START 3, A 8, X 9, L 10, R 11, L2 12, R2 13, L3 14, R3 15.
static const int BT_FUNC_RETRO[BT_NFUNC] = {0, 8, 1, 9, 10, 11, 12, 13, 14, 15, 3, 2};
static const char* const BT_FUNC_KEY[BT_NFUNC] = {"B", "A", "Y", "X", "L", "R", "L2", "R2", "L3", "R3", "START", "SELECT"};
static const char* const BT_FUNC_NAME[BT_NFUNC] = {
    "B (embaixo)", "A (direita)", "Y (esquerda)", "X (em cima)", "L", "R", "L2", "R2", "L3", "R3", "Start", "Select"};
static const char* const BT_PHYS_KEY[BT_NPHYS] = {
    "cruz", "bola", "quadrado", "triangulo", "l1", "r1", "l2", "r2", "l3", "r3", "options", "touchpad", "nenhum"};
static const char* const BT_PHYS_NAME[BT_NPHYS] = {
    "Cruz", "Bola", "Quadrado", "Triângulo", "L1", "R1", "L2", "R2", "L3", "R3", "Options", "Touchpad", "Nenhum"};

typedef struct { int has; int map[BT_NFUNC]; } LumeBtLayer;
typedef struct {
    LumeBtLayer geral;
    int nc; char con[BT_MAXCON][24]; LumeBtLayer cons[BT_MAXCON];
} LumeBotoes;

static inline void lume_bt_default(int out[BT_NFUNC]) { for (int i = 0; i < BT_NFUNC; i++) out[i] = i; }
static inline void lume_bt_init(LumeBotoes* b) { memset(b, 0, sizeof *b); lume_bt_default(b->geral.map); }

// Nome do console como fica no arquivo: só a-z e 0-9 (a pasta do console já é assim).
static inline void lume_bt_conkey(const char* in, char out[24]) {
    int k = 0; for (const char* p = in ? in : ""; *p && k < 23; p++) {
        char c = *p; if (c >= 'A' && c <= 'Z') c = (char)(c - 'A' + 'a');
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out[k++] = c;
    }
    out[k] = 0;
}
static inline int lume_bt_find(const LumeBotoes* b, const char* console) {
    char k[24]; lume_bt_conkey(console, k); if (!k[0]) return -1;
    for (int i = 0; i < b->nc; i++) if (!strcmp(b->con[i], k)) return i;
    return -1;
}
// Camada para escrever (console NULL ou "" = geral). Cria a do console copiando o que valia antes.
static inline LumeBtLayer* lume_bt_layer(LumeBotoes* b, const char* console) {
    if (!console || !console[0] || !strcmp(console, "geral")) {
        if (!b->geral.has) { lume_bt_default(b->geral.map); b->geral.has = 1; }
        return &b->geral;
    }
    int i = lume_bt_find(b, console);
    if (i < 0) {
        char k[24]; lume_bt_conkey(console, k); if (!k[0] || b->nc >= BT_MAXCON) return 0;
        i = b->nc++; memcpy(b->con[i], k, sizeof k); b->cons[i].has = 0;
    }
    LumeBtLayer* L = &b->cons[i];
    if (!L->has) { if (b->geral.has) memcpy(L->map, b->geral.map, sizeof L->map); else lume_bt_default(L->map); L->has = 1; }
    return L;
}
// Mapa que vale para o console (padrão < geral < console).
static inline void lume_bt_effective(const LumeBotoes* b, const char* console, int out[BT_NFUNC]) {
    lume_bt_default(out);
    if (b->geral.has) memcpy(out, b->geral.map, sizeof(int) * BT_NFUNC);
    int i = console ? lume_bt_find(b, console) : -1;
    if (i >= 0 && b->cons[i].has) memcpy(out, b->cons[i].map, sizeof(int) * BT_NFUNC);
}
static inline int lume_bt_console_has(const LumeBotoes* b, const char* console) { int i = lume_bt_find(b, console); return i >= 0 && b->cons[i].has; }

// Troca o botão de uma função. Não mexe nas outras: se o botão já era de outra função, os dois
// ficam no mesmo botão até a pessoa trocar a outra (o menu avisa com lume_bt_conflict).
static inline void lume_bt_set(LumeBotoes* b, const char* console, int f, int phys) {
    if (f < 0 || f >= BT_NFUNC || phys < 0 || phys >= BT_NPHYS) return;
    LumeBtLayer* L = lume_bt_layer(b, console); if (L) L->map[f] = phys;
}
// Próximo/anterior botão para a função (esquerda/direita no menu).
static inline void lume_bt_cycle(LumeBotoes* b, const char* console, int f, int step) {
    if (f < 0 || f >= BT_NFUNC) return;
    int m[BT_NFUNC];
    if (console && console[0]) lume_bt_effective(b, console, m);   // a camada do console parte do que vale agora
    else if (b->geral.has) memcpy(m, b->geral.map, sizeof m); else lume_bt_default(m);
    lume_bt_set(b, console, f, ((m[f] + step) % BT_NPHYS + BT_NPHYS) % BT_NPHYS);
}
// Troca entre si as funções de dois botões (ex.: "Inverter Cruz e Bola").
static inline void lume_bt_swap_phys(LumeBotoes* b, const char* console, int pa, int pb) {
    LumeBtLayer* L = lume_bt_layer(b, console); if (!L) return;
    for (int f = 0; f < BT_NFUNC; f++) { if (L->map[f] == pa) L->map[f] = pb; else if (L->map[f] == pb) L->map[f] = pa; }
}
// Restaurar padrão: console volta à geral; geral (console NULL) volta ao padrão do Lume.
static inline void lume_bt_reset(LumeBotoes* b, const char* console) {
    if (!console || !console[0] || !strcmp(console, "geral")) { b->geral.has = 0; lume_bt_default(b->geral.map); return; }
    int i = lume_bt_find(b, console); if (i >= 0) b->cons[i].has = 0;
}
// Outra função no mesmo botão (para o aviso no menu); -1 = nenhuma.
static inline int lume_bt_conflict(const int map[BT_NFUNC], int f) {
    if (f < 0 || f >= BT_NFUNC || map[f] == BT_NENHUM) return -1;
    for (int g = 0; g < BT_NFUNC; g++) if (g != f && map[g] == map[f]) return g;
    return -1;
}
// Botões apertados (bits do PS4 em raw) -> máscara do libretro (1 << RETRO_DEVICE_ID_JOYPAD_*).
// bits[p] = valor de ORBIS_PAD_BUTTON_* do botão físico p (o teste usa valores inventados).
static inline uint16_t lume_bt_mask(const int map[BT_NFUNC], uint32_t raw, const uint32_t bits[BT_NPHYS]) {
    uint16_t m = 0;
    for (int f = 0; f < BT_NFUNC; f++) { int p = map[f]; if (p >= 0 && p < BT_NENHUM && (raw & bits[p])) m |= (uint16_t)(1u << BT_FUNC_RETRO[f]); }
    return m;
}

static inline int lume_bt_func_of(const char* k, int n) { for (int f = 0; f < BT_NFUNC; f++) if ((int)strlen(BT_FUNC_KEY[f]) == n && !strncmp(BT_FUNC_KEY[f], k, n)) return f; return -1; }
static inline int lume_bt_phys_of(const char* k, int n) { for (int p = 0; p < BT_NPHYS; p++) if ((int)strlen(BT_PHYS_KEY[p]) == n && !strncmp(BT_PHYS_KEY[p], k, n)) return p; return -1; }

// Texto do arquivo: só as camadas que existem, as 12 funções de cada uma.
static inline int lume_bt_dump(const LumeBotoes* b, char* out, int cap) {
    int n = 0; if (cap > 0) out[0] = 0;
    for (int i = -1; i < b->nc; i++) {
        const LumeBtLayer* L = i < 0 ? &b->geral : &b->cons[i]; if (!L->has) continue;
        const char* name = i < 0 ? "geral" : b->con[i];
        for (int f = 0; f < BT_NFUNC; f++) {
            int p = L->map[f]; if (p < 0 || p >= BT_NPHYS) p = f;
            int w = snprintf(out + n, cap - n, "%s.%s=%s\n", name, BT_FUNC_KEY[f], BT_PHYS_KEY[p]);
            if (w < 0 || n + w >= cap) { if (cap > 0) out[n] = 0; return n; }
            n += w;
        }
    }
    return n;
}
// Lê o arquivo. Linha inválida é ignorada; camada que aparece começa do padrão do Lume.
static inline void lume_bt_load(LumeBotoes* b, const char* text, int len) {
    lume_bt_init(b);
    const char* p = text; const char* e = text + len;
    while (p < e) {
        const char* ls = p; while (p < e && *p != '\n') p++;
        const char* le = p; while (le > ls && (le[-1] == '\r' || le[-1] == ' ')) le--;
        const char* dot = ls; while (dot < le && *dot != '.') dot++;
        const char* eq = dot; while (eq < le && *eq != '=') eq++;
        if (dot < le && eq < le) {
            char layer[24]; int ln = (int)(dot - ls); if (ln > 23) ln = 23; memcpy(layer, ls, ln); layer[ln] = 0;
            int f = lume_bt_func_of(dot + 1, (int)(eq - dot - 1)), ph = lume_bt_phys_of(eq + 1, (int)(le - eq - 1));
            if (f >= 0 && ph >= 0) {
                LumeBtLayer* L = 0;
                if (!strcmp(layer, "geral")) { if (!b->geral.has) { lume_bt_default(b->geral.map); b->geral.has = 1; } L = &b->geral; }
                else {
                    int i = lume_bt_find(b, layer);
                    if (i < 0) { char k[24]; lume_bt_conkey(layer, k); if (k[0] && b->nc < BT_MAXCON) { i = b->nc++; memcpy(b->con[i], k, sizeof k); b->cons[i].has = 0; } }
                    if (i >= 0) { L = &b->cons[i]; if (!L->has) { lume_bt_default(L->map); L->has = 1; } }
                }
                if (L) L->map[f] = ph;
            }
        }
        if (p < e) p++;
    }
}
#endif
