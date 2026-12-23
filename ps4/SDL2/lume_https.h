// Cliente HTTPS próprio (BearSSL) para servidores que o SSL do PS4 não aceita (certificado ECDSA,
// ex.: pkg-zone.com). Portátil: a rede, a entropia e o relógio vêm da plataforma via LumeNet.
#pragma once
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct LumeNet {
    void* user;
    // Abre conexão TCP; devolve um identificador >= 0 ou < 0 (preencha why).
    int  (*connect)(void* user, const char* host, int port, char* why, int whyLen);
    int  (*read)(void* user, int h, unsigned char* buf, size_t len);         // >0 bytes, 0 fim, <0 erro
    int  (*write)(void* user, int h, const unsigned char* buf, size_t len);  // >0 bytes, <0 erro
    void (*close)(void* user, int h);
    void (*entropy)(void* user, unsigned char* out, size_t len);            // bytes aleatórios
    void (*now)(void* user, uint32_t* daysSince0AD, uint32_t* secondsInDay); // relógio para o X.509
    // Chamados ao baixar a resposta final (2xx). Retorne != 0 para interromper.
    int  (*onHeaders)(void* user, int status, long long contentLength);
    int  (*onData)(void* user, const unsigned char* buf, size_t len);
    // Opcional: cabeçalhos extras, cada um terminando em "\r\n" (ex.: "Authorization: Basic ...\r\n").
    const char* extraHeaders;
    // Opcional (zere a struct): impressões SHA-256 do certificado do servidor da PRÓPRIA pessoa (autoassinado),
    // aceito no lugar da verificação normal só para o endereço pedido. Ver lume_https.cpp.
    const char* pin;
} LumeNet;
#define LUME_HTTPS_TEM_PIN 1

enum {
    LUME_HTTPS_ERR_NET = -1,      // DNS/conexão/leitura
    LUME_HTTPS_ERR_TLS = -2,      // falha no TLS
    LUME_HTTPS_ERR_PROTO = -3,    // resposta HTTP inválida
    LUME_HTTPS_ABORTED = -4,      // onHeaders/onData pediu para parar
    LUME_HTTPS_ERR_REDIRECT = -5  // redirecionamentos demais
};

// GET em https:// (ou http://), seguindo redirecionamentos. Devolve o status HTTP final (>= 0)
// ou um código LUME_HTTPS_*. Em erro, "why" explica o motivo.
int lume_https_get(const char* url, LumeNet* net, char* why, int whyLen);
// POST/PUT com corpo (sem seguir redirecionamentos; GET cai em lume_https_get). A resposta 2xx chega por
// onHeaders/onData; outros status voltam só como número (ex.: 401, 409).
int lume_https_request(const char* method, const char* url, LumeNet* net, const void* body, size_t bodyLen,
                       const char* contentType, char* why, int whyLen);

#ifdef __cplusplus
}
#endif
