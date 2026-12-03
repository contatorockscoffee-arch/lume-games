// Ver lume_update.h. Sem libc: só BearSSL e lume_alloc/lume_free.
#include "lume_update.h"
#include "lume_update_key.h"
#include "bearssl.h"

extern "C" void* lume_alloc(size_t n);
extern "C" void  lume_free(void* p);

static size_t slen(const char* s) { size_t n = 0; while (s && s[n]) n++; return n; }
static int hexv(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }

extern "C" int lume_update_verify(const char* version, const char* contentId, long long size,
                                  const char* sha256hex, const char* url, const char* sigHex) {
    if (!version || !contentId || !sha256hex || !url || !sigHex || size <= 0) return 0;
    // assinatura: 64 bytes (r||s) em 128 dígitos hex
    if (slen(sigHex) != 128 || slen(sha256hex) != 64) return 0;
    unsigned char sig[64];
    for (int i = 0; i < 64; i++) { int a = hexv(sigHex[i * 2]), b = hexv(sigHex[i * 2 + 1]); if (a < 0 || b < 0) return 0; sig[i] = (unsigned char)(a << 4 | b); }
    for (int i = 0; i < 64; i++) if (hexv(sha256hex[i]) < 0) return 0;

    // mensagem, passada em pedaços para o SHA-256 (sem montar o texto inteiro)
    char num[24]; int k = 0; { long long v = size; char t[24]; int n = 0; while (v > 0 && n < 20) { t[n++] = (char)('0' + v % 10); v /= 10; } while (n) num[k++] = t[--n]; num[k] = 0; }
    char sha[65]; for (int i = 0; i < 64; i++) { char c = sha256hex[i]; sha[i] = (c >= 'A' && c <= 'F') ? (char)(c - 'A' + 'a') : c; } sha[64] = 0;
    const char* parts[6] = {"LUME-PS4-UPDATE-1", version, contentId, num, sha, url};
    br_sha256_context ctx; br_sha256_init(&ctx);
    for (int i = 0; i < 6; i++) { if (i) br_sha256_update(&ctx, "\n", 1); br_sha256_update(&ctx, parts[i], slen(parts[i])); }
    unsigned char hash[32]; br_sha256_out(&ctx, hash);

    br_ec_public_key pk;
    pk.curve = BR_EC_secp256r1;
    pk.q = (unsigned char*)LUME_UPDATE_PUBKEY;
    pk.qlen = sizeof LUME_UPDATE_PUBKEY;
    return br_ecdsa_i31_vrfy_raw(&br_ec_p256_m31, hash, sizeof hash, &pk, sig, sizeof sig) ? 1 : 0;
}
