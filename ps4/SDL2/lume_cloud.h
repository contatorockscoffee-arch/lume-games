// Nuvem de saves do Lume Games (API no Railway). O PS4 entra na conta por código na tela (sem digitar
// senha no console) e sincroniza /data/lume/saves e /data/lume/states com a nuvem. O Lume Desktop usa a
// mesma conta e o mesmo formato de caminho, então o save normal (.srm) passa de um para o outro.
#pragma once
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// base: o mesmo LumeNet do resto do app (connect/read/write/entropia/relógio); initFn liga a rede do PS4.
void        lume_cloud_setup(const void* lumeNetBase, bool (*initFn)(void));
int         lume_cloud_linked(void);            // 1 = este PS4 está conectado a uma conta
const char* lume_cloud_email(void);

// Monta o relay autenticado do Internet Archive para um link direto. Devolve 1
// quando o PS4 está pareado e o destino pertence ao Archive; `headers` recebe
// o Bearer da conta Lume para o pedido HTTPS. A senha/cookie nunca fica no PKG.
int         lume_cloud_archive_proxy(const char* original, char* url, int urlN, char* headers, int headersN);

// Sincronização em segundo plano. quiet = 1: só avisa se algo mudou ou se deu erro.
int         lume_cloud_sync_start(int quiet);   // 1 = começou
int         lume_cloud_busy(void);
int         lume_cloud_poll(char* msg, int n);  // 1 = terminou (msg = resumo para mostrar; "" = nada a dizer)
void        lume_cloud_status(char* out, int n); // texto curto para Configurações ("há 3 min", "sincronizando…")

// Conectar por código. pair_state: 0 pedindo o código, 1 mostrando o código, 2 conectado, -1 erro/expirou.
int         lume_cloud_pair_start(void);
int         lume_cloud_pair_state(char* code, int cn, char* url, int un, uint8_t* qr, int* qrSize, char* status, int sn);
void        lume_cloud_pair_cancel(void);
void        lume_cloud_unlink(void);

// Cópia de segurança de saves e estados para o pendrive (lume/backup-saves/<data>).
int         lume_cloud_export_usb(char* msg, int n);

// Perfil da conta (2.4.0). refresh: busca apelido e avatar em segundo plano; setAvatar ("lume-gato") troca o
// avatar antes de buscar (nullptr/"" = só buscar). get: copia o último perfil lido; 1 = chegou um perfil novo.
int         lume_cloud_profile_refresh(const char* setAvatar);
int         lume_cloud_profile_get(char* nick, int nn, char* avatar, int an);
int         lume_cloud_profile_busy(void);

// Lista da conta e capas (lume_lista.h). conta: id da conta desta sessão ("" e 0 = sem conta). baixar: GET de um caminho ("/...")
// deste servidor, entregue aos pedaços (não junta na memória); devolve o status ou < 0 sem rede ou cortado no meio.
int         lume_cloud_conta(char* out, int n);
int         lume_cloud_baixar(const char* caminho, int comConta, const char* etag, int (*recebe)(void*, const unsigned char*, size_t), void* ru, char* why, int wl);

// Pedido à API com a conta conectada (bloqueia: chamar de uma thread). Devolve o status HTTP (< 0 sem rede);
// *resp recebe o corpo 2xx (liberar com free); erro volta só como status. Usado pela Comunidade (lume_comunidade.cpp).
int         lume_cloud_api(const char* method, const char* pathQ, const char* json, char** resp, int* respLen, char* why, int wl);

#ifdef __cplusplus
}
#endif
