// Atualização online do Lume Games: conferência da assinatura do manifesto.
// Portátil (só BearSSL): o mesmo código roda no PS4 e no teste do PC (tools/https-test).
#pragma once
#ifdef __cplusplus
extern "C" {
#endif

// Confere a assinatura (ECDSA P-256 / SHA-256, "sig" em hex de r||s) do manifesto publicado por
// tools/release/publicar-ps4.mjs. A mensagem assinada é:
//   "LUME-PS4-UPDATE-1\n<version>\n<content_id>\n<size>\n<sha256 minúsculo>\n<url>"
// Devolve 1 se a assinatura bate com a chave pública do app (lume_update_key.h), 0 se não.
int lume_update_verify(const char* version, const char* contentId, long long size,
                       const char* sha256hex, const char* url, const char* sigHex);

#ifdef __cplusplus
}
#endif
