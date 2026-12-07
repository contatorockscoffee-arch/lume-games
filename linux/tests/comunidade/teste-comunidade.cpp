// Teste da Comunidade (ps4/SDL2/lume_comunidade.cpp) com uma API inventada: respostas em JSON como as do
// cloud/server.js, com acento, aspas, \n, \u00e9 e emoji em par (\ud83c\udfae). Sem rede e sem conta de verdade.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <SDL2/SDL.h>
#include "lume_comunidade.h"

static const char* ROOMS = "{\"rooms\":[{\"id\":\"geral\",\"name\":\"Geral\",\"topic\":\"Papo livre sobre jogos\",\"official\":true,\"mine\":false,\"here\":3,\"lastAt\":null,\"count\":12},"
    "{\"id\":\"u-abc\",\"name\":\"Retr\\u00f4\",\"topic\":\"\",\"official\":false,\"mine\":true,\"here\":0,\"lastAt\":\"2026-12-05T02:00:00.000Z\",\"count\":0}],\"reactions\":[\"x\"]}";
static const char* MSGS = "{\"room\":{\"id\":\"geral\",\"name\":\"Geral\"},\"here\":[],\"reactions\":[],\"messages\":["
    "{\"id\":\"m1\",\"text\":\"Ol\xC3\xA1, \\\"pessoal\\\"!\\nTudo bem? \\ud83c\\udfae\",\"at\":\"2026-12-05T01:30:00.000Z\",\"mine\":false,\"author\":{\"id\":\"u1\",\"nickname\":\"Jogador Teste\",\"avatar\":\"\",\"color\":\"\",\"admin\":false},\"reactions\":[{\"emoji\":\"x\",\"count\":1,\"mine\":true}]},"
    "{\"id\":\"m2\",\"text\":\"Caf\\u00e9\",\"at\":\"2026-12-05T02:05:00.000Z\",\"mine\":true,\"author\":{\"id\":\"eu\",\"nickname\":\"Eu Teste\"},\"reactions\":[]}]}";
static const char* RULES = "{\"version\":1,\"rules\":[\"Respeite todo mundo.\",\"Nada de spam.\"],\"accepted\":true}";
static char enviado[2000];

extern "C" {
int lume_cloud_linked(void) { return 1; }
int lume_cloud_api(const char* method, const char* path, const char* json, char** resp, int* len, char*, int) {
    const char* r = nullptr;
    if (!strcmp(path, "/rooms")) r = ROOMS;
    else if (!strncmp(path, "/rooms/messages?r=", 18)) r = MSGS;
    else if (!strcmp(path, "/community/rules")) r = RULES;
    else if (!strcmp(path, "/rooms/send")) { snprintf(enviado, sizeof enviado, "%s %s", method, json); r = "{\"ok\":true}"; }
    if (!r) return 404;
    *resp = strdup(r); *len = (int)strlen(r); return 200;
}
static int nSalas, nMsgs, estado = -1;
void lume_toast(const char* t) { printf("aviso: %s\n", t); }
void lume_comm_ui_begin(int e, const char*) { estado = e; nSalas = 0; nMsgs = 0; }
void lume_comm_ui_rule(const char* t) { printf("regra: %s\n", t); }
void lume_comm_ui_room(const char* n, const char* t, int h, int c) { nSalas++; printf("sala: %s | %s | %d aqui | %d\n", n, t, h, c); }
void lume_comm_ui_msg(const char* n, const char* t, const char* w, int m) { nMsgs++; printf("msg: %s | %s | %s | %s\n", n, w, m ? "minha" : "outra", t); }
void lume_comm_ui_end(void) {}
}
static bool espera(int sala, bool (*ok)()) {
    for (int i = 0; i < 300; i++) { if (lume_comm_tick(1, sala, SDL_GetTicks())) lume_comm_publish(); if (ok()) return true; SDL_Delay(10); }
    return false;
}
int main() {
    SDL_Init(0);
    if (!espera(-1, [] { return estado == 2 && nSalas == 2; })) { printf("FALHOU: salas\n"); return 1; }
    if (!espera(0, [] { return nMsgs == 2; })) { printf("FALHOU: mensagens\n"); return 1; }
    lume_comm_send(0, "Oi \"todos\"\nlinha 2");
    if (!espera(0, [] { return enviado[0] != 0; })) { printf("FALHOU: envio\n"); return 1; }
    printf("enviado: %s\n", enviado);
    char t[64]; lume_comm_json_str("\"a\\u00e9\\ud83c\\udfaeb\"", t, sizeof t);
    printf("json: %s\n", t);
    return 0;
}
