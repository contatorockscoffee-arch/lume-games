// Vários jogadores: o adaptador (multitap) que cada console tinha e como ligar cada um no emulador.
// Sem estado e sem SDL, para testar sozinho (linux/tests/jogadores). Números conferidos no código dos emuladores
// nas versões usadas pelo Lume. Quem não aparece aqui já lê os controles direto, sem ligar nada: N64 e Atari (4),
// Amiga (4), Atari 2600 (4, QuadTari, pelo jogo), PC Engine (5, "sgx_multitap" já ligado), fliperama (6 no FBNeo, 8 no MAME) e Mr.Boom (8).
#pragma once
#include <stdio.h>
#include <string.h>
#include "libretro.h"

#ifdef LUME_LINUX
#define LUME_MAX_JOG 8      // Bartop: um por controle ligado
#else
#define LUME_MAX_JOG 4      // PS4: um por usuário, e o PS4 só deixa 4 entrarem
#endif

enum { MT_NONE, MT_PS1, MT_SNES, MT_MD, MT_NES, MT_32X, MT_SATURN, MT_C64, MT_JAGUAR };

static inline int lume_jog_tipo(const char* core, const char* pasta) {
    if (!strcmp(core, "pcsx_rearmed")) return MT_PS1;
    if (!strcmp(core, "snes9x2010")) return MT_SNES;
    if (!strcmp(core, "genesis_plus_gx")) return !strcmp(pasta, "megadrive") || !strcmp(pasta, "segacd") ? MT_MD : MT_NONE;
    if (!strcmp(core, "fceumm")) return MT_NES;
    if (!strcmp(core, "picodrive")) return MT_32X;
    if (!strcmp(core, "yabause")) return MT_SATURN;
    if (!strcmp(core, "vice_x64sc")) return MT_C64;
    if (!strcmp(core, "virtualjaguar")) return MT_JAGUAR;
    return MT_NONE;
}

// Portas que o emulador aceita configurar. Só passa de 4 em quem confere o número (os outros podem cair).
static inline int lume_jog_portas(const char* core) {
    static const struct { const char* core; int n; } P[] = {{"fceumm", 5}, {"mednafen_supergrafx", 5}, {"fbneo", 6},
        {"pcsx_rearmed", 8}, {"yabause", 8}, {"mame2003_plus", 8}};
    for (unsigned i = 0; i < sizeof P / sizeof P[0]; i++) if (!strcmp(core, P[i].core)) return P[i].n;
    return 4;
}

// Modos do menu "Jogadores". Modo 0 = como o console vinha da caixa; modo 1 = o que liga sozinho com 3+ controles.
static const struct { int tipo; int max; const char* nome; } LUME_JOG_MODOS[] = {
    {MT_PS1, 2, "sem adaptador"}, {MT_PS1, 5, "multitap na entrada 2"}, {MT_PS1, 5, "multitap na entrada 1"}, {MT_PS1, 8, "dois multitaps"},
    {MT_SNES, 2, "sem adaptador"}, {MT_SNES, 5, "multitap"},
    {MT_MD, 2, "sem adaptador"}, {MT_MD, 5, "Team Player na entrada 2"}, {MT_MD, 5, "Team Player na entrada 1"}, {MT_MD, 4, "4 Way Play da EA"},
    {MT_NES, 0, "automático, pelo jogo"}, {MT_NES, 4, "Four Score"}, {MT_NES, 4, "adaptador do Famicom"},
    {MT_32X, 2, "sem adaptador"}, {MT_32X, 4, "Team Player"}, {MT_32X, 4, "4 Way Play da EA"},
    {MT_SATURN, 2, "sem adaptador"}, {MT_SATURN, 12, "multitap"},
    {MT_C64, 2, "sem adaptador"}, {MT_C64, 4, "adaptador Protovision"}, {MT_C64, 4, "adaptador Hitmen"},
    {MT_JAGUAR, 2, "sem adaptador"}, {MT_JAGUAR, 4, "Team Tap na entrada 1"}, {MT_JAGUAR, 5, "Team Tap na entrada 2"}};
#define LUME_JOG_NMODOS ((int)(sizeof LUME_JOG_MODOS / sizeof LUME_JOG_MODOS[0]))

static inline int lume_jog_modos(int tipo) {
    int n = 0; for (int i = 0; i < LUME_JOG_NMODOS; i++) if (tipo && LUME_JOG_MODOS[i].tipo == tipo) n++;
    return n;
}
static inline void lume_jog_nome(int tipo, int modo, char* out, size_t len) {
    if (len) out[0] = 0;
    for (int i = 0; i < LUME_JOG_NMODOS; i++) {
        if (LUME_JOG_MODOS[i].tipo != tipo || modo-- != 0) continue;
        int m = LUME_JOG_MODOS[i].max; if (m > LUME_MAX_JOG) m = LUME_MAX_JOG;
        if (!m) snprintf(out, len, "%s", LUME_JOG_MODOS[i].nome);
        else snprintf(out, len, m > 2 ? "até %d (%s)" : "%d (%s)", m, LUME_JOG_MODOS[i].nome);
        return;
    }
}
// O NES reconhece sozinho os jogos de 4 jogadores; os outros ligam o adaptador quando há 3 ou mais controles.
static inline int lume_jog_liga_sozinho(int tipo, int controles) { return tipo != MT_NONE && tipo != MT_NES && controles >= 3; }

// Aparelho ligado em cada porta do emulador.
static inline unsigned lume_jog_aparelho(int tipo, int modo, int porta, int ligado) {
    switch (tipo) {
        case MT_SNES: if (modo && porta == 1) return RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_JOYPAD, 0); break;      // jogadores 2 a 5
        case MT_MD:
            if (modo == 3 && porta < 2) return RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_JOYPAD, 4);                    // 4 Way Play usa as duas
            if ((modo == 1 && porta == 1) || (modo == 2 && porta == 0)) return RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_JOYPAD, 6);
            break;
        case MT_NES:   // portas 3 e 4 = jogadores; a 5ª é a entrada de expansão do Famicom
            if (modo && (porta == 2 || porta == 3)) return RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_JOYPAD, 1);
            if (modo && porta == 4) return modo == 2 ? RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_JOYPAD, 2) : RETRO_DEVICE_NONE;
            break;
        case MT_JAGUAR: if (modo && porta == modo - 1) return RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_JOYPAD, 0); break;
        case MT_SATURN: if (modo && porta >= 2 && !ligado) return RETRO_DEVICE_NONE; break;   // lugar vazio no adaptador
    }
    return RETRO_DEVICE_JOYPAD;
}

// Controle que responde por cada porta do emulador. Só o Jaguar embaralha: a tomada 1 de cada entrada são as portas 1 e
// 2, e as outras três vêm depois (3 a 5 na entrada 1, 6 a 8 na entrada 2). Com o Team Tap na entrada 1, o jogador 2
// também responde pela entrada 2, para os jogos de 2 jogadores continuarem funcionando.
static inline unsigned lume_jog_controle(int tipo, int modo, unsigned porta) {
    static const unsigned J[2][8] = {{0, 1, 1, 2, 3, 99, 99, 99}, {0, 1, 99, 99, 99, 2, 3, 4}};
    return tipo == MT_JAGUAR && modo && porta < 8 ? J[modo - 1][porta] : porta;
}

// Opção do emulador que liga o adaptador; NULL = vale a escolha de "Opções do emulador".
static inline const char* lume_jog_opcao(int tipo, int modo, const char* chave) {
    static const char* const PS1[] = {"disabled", "port 2", "port 1", "ports 1 and 2"};
    if (tipo == MT_PS1 && !strcmp(chave, "pcsx_rearmed_multitap")) return PS1[modo & 3];
    // Saturn: com um adaptador só, o emulador não troca com o jogo aberto; com os dois, troca
    if (tipo == MT_SATURN && (!strcmp(chave, "yabause_multitap_port1") || !strcmp(chave, "yabause_multitap_port2"))) return modo ? "enabled" : "disabled";
    if (tipo == MT_32X && modo && !strcmp(chave, "picodrive_input1")) return modo == 1 ? "team player" : "4way play";
    if (tipo == MT_C64 && modo && !strcmp(chave, "vice_userport_joytype")) return modo == 1 ? "CGA" : "HIT";
    return NULL;
}

// Lugar (0 = jogador 1) de um usuário: o que já era dele; senão um vazio; senão o de quem saiu. -1 = lotado.
static inline int lume_jog_lugar(const int* dono, const int* presente, int n, int usuario) {
    for (int i = 0; i < n; i++) if (dono[i] == usuario) return i;
    for (int i = 1; i < n; i++) if (dono[i] < 0) return i;
    for (int i = 1; i < n; i++) if (!presente[i]) return i;
    return -1;
}
