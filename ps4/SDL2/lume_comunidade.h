// Comunidade do Lume (as mesmas salas do Lume Desktop, na API do Railway: GET /rooms, GET /rooms/messages,
// POST /rooms/send, GET/POST /community/rules). A rede roda numa thread; a interface (lume_core) só recebe
// cópias prontas por lume_comm_publish. Usa a Conta Lume já conectada (lume_cloud).
#pragma once
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Chamar a cada quadro. visivel = 1 quando a aba Comunidade está na tela (só então busca na rede).
// sala = índice da sala aberta (-1 = nenhuma). Devolve 1 quando chegaram dados novos (lume_comm_publish).
int  lume_comm_tick(int visivel, int sala, uint32_t agoraMs);
// Copia o estado para a interface (lume_comm_ui_*) quando lume_comm_tick devolveu 1.
void lume_comm_publish(void);
void lume_comm_send(int sala, const char* texto);   // manda em segundo plano (o resultado volta num aviso)
void lume_comm_accept_rules(void);
void lume_comm_refresh(void);                       // busca salas e mensagens agora

// Texto JSON -> UTF-8 (\" \\ \n \uXXXX, inclusive pares de emoji). Usado também pelo teste.
int  lume_comm_json_str(const char* p, char* out, int n);   // p aponta para a aspa de abertura; devolve o fim

#ifdef __cplusplus
}
#endif
