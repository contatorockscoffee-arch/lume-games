#!/bin/sh
# 2026-12-09: downloads do Internet Archive vão direto do archive.org, sem o relay do servidor (cada byte
# repassado virava saída paga no Railway). Dados inventados, sem rede.
# - o Cookie da sessão só vai para archive.org e *.archive.org (lume_archive_cookie.h);
# - a resposta de /archive/cookie vira um cabeçalho Cookie sem quebra de linha injetada;
# - lume_cloud.cpp nunca mais monta endereço /archive/proxy e lume_https.cpp tira o Cookie fora do Archive.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/t.cpp" <<'EOF'
#include "lume_archive_cookie.h"
#include <cstdio>
#include <cstring>
static int f = 0;
static void ok(bool c, const char* o) { if (!c) { printf("FALHA %s\n", o); f++; } }
int main() {
    ok(lume_archive_host("archive.org"), "archive.org");
    ok(lume_archive_host("ia800300.us.archive.org"), "subdomínio do Archive");
    ok(lume_archive_host("ARCHIVE.ORG"), "maiúsculas");
    ok(!lume_archive_host("example.com"), "example.com");
    ok(!lume_archive_host("evilarchive.org"), "evilarchive.org");
    ok(!lume_archive_host("archive.org.example.com"), "archive.org.example.com");
    ok(!lume_archive_host(""), "vazio");
    char h[64];
    ok(lume_archive_url_host("https://ia800300.us.archive.org:443/x/jogo-teste.zip", h, sizeof h) && !strcmp(h, "ia800300.us.archive.org"), "host da URL");
    ok(!lume_archive_url_host("ftp://archive.org/x", h, sizeof h), "ftp recusado");
    char o[256];
    ok(lume_tira_cookie("Cookie: logged-in-user=ana\r\nRange: bytes=10-\r\n", o, sizeof o) && !strcmp(o, "Range: bytes=10-\r\n"), "tira o Cookie e mantém o Range");
    ok(!lume_tira_cookie("Range: bytes=0-\r\n", o, sizeof o) && !strcmp(o, "Range: bytes=0-\r\n"), "sem Cookie fica igual");
    ok(lume_tira_cookie("cookie: x=1\r\n", o, sizeof o) && !o[0], "cookie minúsculo também sai");
    ok(lume_archive_cookie_hdr("{\"cookie\":\"logged-in-user=ana-teste; logged-in-sig=assinatura-teste\"}", o, sizeof o)
       && !strcmp(o, "Cookie: logged-in-user=ana-teste; logged-in-sig=assinatura-teste\r\n"), "monta o Cookie");
    ok(!lume_archive_cookie_hdr("{\"cookie\":\"a=1\r\nX-Outro: 2\"}", o, sizeof o) && !o[0], "quebra de linha no cookie é recusada");
    ok(!lume_archive_cookie_hdr("{\"error\":\"Faça login\"}", o, sizeof o) && !o[0], "sem cookie");
    ok(!lume_archive_cookie_hdr("{\"cookie\":\"\"}", o, sizeof o) && !o[0], "cookie vazio");
    char pequeno[12]; ok(!lume_archive_cookie_hdr("{\"cookie\":\"logged-in-user=ana-teste\"}", pequeno, sizeof pequeno) && !pequeno[0], "espaço curto");
    printf(f ? "%d falhas\n" : "ok: Cookie do Archive só para archive.org\n", f); return f != 0;
}
EOF
g++ -std=gnu++17 -Wall -I"$P/SDL2" -o "$T/t" "$T/t.cpp"
"$T/t"
C="$P/SDL2/lume_cloud.cpp"; H="$P/SDL2/lume_https.cpp"
if grep -q '/archive/proxy' "$C"; then echo "FALHA: lume_cloud.cpp ainda monta o relay /archive/proxy (download pago no servidor)"; exit 1; fi
grep -q 'call("GET", "/archive/cookie"' "$C" || { echo "FALHA: lume_cloud.cpp não pede /archive/cookie"; exit 1; }
grep -q 'lume_archive_host(u->host)' "$H" && grep -q 'lume_tira_cookie(hdrOrig' "$H" || { echo "FALHA: lume_https.cpp não tira o Cookie fora do Archive"; exit 1; }
echo "ok: download do Archive direto, sem o servidor no meio"
