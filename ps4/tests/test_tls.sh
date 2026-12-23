#!/bin/sh
# 2026-12-23: o cliente HTTPS do Lume (PS4 e Bartop) confere o certificado e não vaza senha, token nem cookie.
# Autoridades e certificados inventados, só em 127.0.0.1. Precisa de g++, openssl e python3.
set -eu
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); SRV=
trap '[ -z "$SRV" ] || kill "$SRV" 2>/dev/null; rm -rf "$T"' EXIT
cd "$T"
ssl() { openssl "$@" >/dev/null 2>&1 || { echo "FALHA: openssl $*"; exit 1; }; }
ssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 30 -subj "/CN=Lume Teste RSA"
ssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:secp384r1 -nodes -keyout caec.key -out caec.crt -days 30 -subj "/CN=Lume Teste EC"
echo "subjectAltName=DNS:localhost,DNS:outro.test,DNS:archive.org,DNS:publico.example.com" > san
ssl req -newkey rsa:2048 -nodes -keyout boa.key -out boa.csr -subj "/CN=localhost"
ssl x509 -req -in boa.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out boa.pem -days 20 -extfile san
ssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout ec.key -out ec.csr -subj "/CN=localhost"
ssl x509 -req -in ec.csr -CA caec.crt -CAkey caec.key -CAcreateserial -out ec.pem -days 20 -extfile san
ssl req -x509 -newkey rsa:2048 -nodes -keyout solta.key -out solta.pem -days 20 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost"
cat boa.pem boa.pem ca.crt > rep.pem; cp boa.key rep.key   # servidor que manda o certificado repetido
python3 -I "$P/tools/gerar-cas.py" --saida "$T/cas_teste.h" "$T/ca.crt" "$T/caec.crt" >/dev/null
g++ -O1 -std=gnu++17 -w -DLUME_CA_HEADER="\"$T/cas_teste.h\"" -I "$P/SDL2" -I "$P/vendor/bearssl/inc" -o cli \
    "$P/tests/test_tls.cpp" "$P/SDL2/lume_https.cpp" "$P/vendor/bearssl/lib/libbearssl-ps4.a"
python3 -I "$P/tests/test_tls_servidor.py" "$T" & SRV=$!
i=0; while [ ! -f portas ]; do i=$((i + 1)); [ $i -lt 100 ] || { echo "FALHA: servidor não subiu"; exit 1; }; sleep 0.1; done
. ./portas
F=0
caso() {   # "o que confere" resultado-esperado argumentos...
    o=$1; quero=$2; shift 2; : > pedidos.txt; saiu=$(./cli "$@")
    case "$saiu" in $quero*) echo "ok: $o";; *) echo "FALHOU: $o (esperava $quero, veio: $saiu)"; F=1;; esac
}
chegou() { if grep -qE -- "$2" pedidos.txt; then echo "ok: $1"; else echo "FALHOU: $1"; cat pedidos.txt; F=1; fi; }
nao_chegou() { if grep -qE -- "$2" pedidos.txt; then echo "FALHOU: $1"; cat pedidos.txt; F=1; else echo "ok: $1"; fi; }

caso "autoridade conhecida (RSA) é aceita" 200 "https://localhost:$P_boa/a"
caso "autoridade conhecida (EC) é aceita" 200 "https://localhost:$P_ec/a"
caso "certificado falso (autoassinado) é recusado" -2 "https://localhost:$P_solta/a" -H "Authorization: Bearer segredo-teste"
nao_chegou "nada do token chega ao servidor falso" "segredo-teste"
caso "certificado falso também recusa o envio de senha (POST)" -2 "https://localhost:$P_solta/a" -X POST
caso "certificado de outro nome é recusado" -2 "https://errado.test:$P_boa/a"
caso "certificado fora da validade é recusado" -2 "https://localhost:$P_boa/a" -anos 2

caso "certificado repetido pelo servidor não derruba um site legítimo" 200 "https://localhost:$P_rep/a"

# CDN oficial da PlayStation: o nome pode não bater, mas a cadeia continua obrigatória
caso "PlayStation com nome diferente e cadeia conhecida passa" 200 "https://gs2.teste.playstation.net:$P_boa/a"
caso "PlayStation com certificado falso é recusado" -2 "https://gs2.teste.playstation.net:$P_solta/a"

# servidor da própria pessoa (rede.txt: certificado = impressão)
FP=$(openssl x509 -in solta.pem -noout -fingerprint -sha256 | cut -d= -f2)
caso "a recusa mostra a impressão do certificado" "-2*$(echo "$FP" | tr -d :)" "https://localhost:$P_solta/a"
caso "impressão confiada à mão é aceita" 200 "https://localhost:$P_solta/a" -pin "$FP"
caso "impressão errada é recusada" -2 "https://localhost:$P_solta/a" -pin "$(echo "$FP" | tr 0-9A-F 1-9A-F0)"
caso "a impressão não vale para o endereço do redirecionamento" -2 "https://localhost:$P_solta/vai?para=https://outro.test:{solta}/a" -pin "$FP"

# senha/token só para o endereço pedido; sem TLS só na rede de casa
caso "redirecionamento para outro site" 200 "https://localhost:$P_boa/vai?para=https://outro.test:{ec}/fim" -H "Authorization: Bearer segredo-teste"
chegou "o token vai para o endereço pedido" "/vai.*auth=Bearer segredo-teste"
chegou "o token não acompanha o redirecionamento" "/fim auth=- "
caso "redirecionamento no mesmo site" 200 "https://localhost:$P_boa/vai?para=/fim" -H "Authorization: Bearer segredo-teste"
chegou "no mesmo site o token continua" "/fim auth=Bearer segredo-teste"
caso "https que cai para http fora de casa" 200 "https://publico.example.com:$P_boa/vai?para=http://publico.example.com:{http}/fim" -H "Authorization: Bearer segredo-teste" -H "Cookie: c=teste"
chegou "sem token nem cookie em claro" "/fim auth=- cookie=-"
caso "senha em http público não sai (e avisa)" "401*https" "http://publico.example.com:$P_http/privado" -H "Authorization: Basic segredo-teste"
nao_chegou "senha em http público não chega" "segredo-teste"
caso "senha em http na rede de casa continua valendo" 200 "http://192.168.0.9:$P_http/privado" -H "Authorization: Basic segredo-teste"
caso "POST com dados em http público é recusado" -2 "http://publico.example.com:$P_http/a" -X POST
caso "cookie do Archive em https" 200 "https://archive.org:$P_boa/a" -H "Cookie: c=teste"
chegou "cookie vai ao Archive com TLS" "cookie=c=teste"
caso "cookie do Archive em http" 200 "http://archive.org:$P_http/a" -H "Cookie: c=teste"
nao_chegou "cookie não vai em claro" "c=teste"

[ "$F" = 0 ] && echo "ok: TLS verificado e credenciais protegidas" || echo "test_tls: HÁ FALHAS"
exit "$F"
