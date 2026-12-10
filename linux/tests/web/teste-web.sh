#!/bin/sh
# Teste do Chrome fora da tela (linux/app/compat/lume_web.cpp) com o Google Chrome de verdade e uma página inventada
# servida em 127.0.0.1 (nada de Spotify, nada de login). Roda no runner ubuntu do GitHub (job "web" do linux-app.yml).
#
# Para cada jeito de subir o Chrome (LUME_WEB_MODOS, padrão "headless cage"):
#   1. o "Lume" sobe o Chrome, vê o primeiro quadro e sai sem fechar;
#   2. outro "Lume" reaproveita o mesmo Chrome e confere quadro, clique, texto, tecla, roda, JS, navegação, parar os
#      quadros, Widevine, som (gravado de uma placa de som virtual, se houver) e lume_web_parar.
# Falha (saída 1) se o jeito padrão (MODO_PADRAO em lume_web.cpp) não passar. O outro jeito só é mostrado.
# Uso: sh linux/tests/web/teste-web.sh   (CHROME=caminho troca o navegador)
set -u
AQUI=$(cd "$(dirname "$0")" && pwd); COMPAT=$(cd "$AQUI/../../app/compat" && pwd)
T=$(mktemp -d)
MODOS=${LUME_WEB_MODOS:-headless cage}
PADRAO=$(sed -n 's/^#define MODO_PADRAO "\(.*\)"/\1/p' "$COMPAT/lume_web.cpp")
if [ -z "${CHROME:-}" ]; then
    if [ -x /opt/google/chrome/chrome ]; then CHROME=/opt/google/chrome/chrome; else CHROME=$(command -v google-chrome || true); fi
fi
[ -x "$CHROME" ] || { echo "FALHOU: sem Google Chrome ($CHROME)"; exit 1; }
echo "Chrome: $("$CHROME" --version 2>/dev/null)   jeito padrão do Lume: $PADRAO"

g++ -O2 -std=gnu++17 -fno-exceptions -Wall -I"$COMPAT" -o "$T/teste-web" "$AQUI/teste-web.cpp" "$COMPAT/lume_web.cpp" \
    "$COMPAT/stb_image_impl.cpp" -lpthread || { echo "FALHOU: não compilou"; exit 1; }

python3 -m http.server 8765 --bind 127.0.0.1 --directory "$AQUI" > "$T/http.txt" 2>&1 &
HTTP=$!
sleep 1
URL=http://127.0.0.1:8765/pagina.html

# Som: placa virtual do ALSA (snd-aloop; o que o Chrome toca na placa 0 sai na gravação do outro lado) ou, se o kernel
# do runner não tiver o módulo, uma saída nula do PulseAudio (pactl load-module module-null-sink sink_name=lume_teste).
# O ALSA puro sem placa nenhuma não serve: sem placa o Chrome usa saída falsa em qualquer modo.
PLACA=""; GRAVA=""
if aplay -l 2>/dev/null | grep -q Loopback; then
    PLACA="ALSA"; GRAVA="arecord -q -D plughw:Loopback,1,0 -f S16_LE -r 48000 -c 2 -d 3"
    echo "placa de som virtual: $(aplay -l | grep -m 1 Loopback)"
elif pactl list short sinks 2>/dev/null | grep -q lume_teste; then
    PLACA="PulseAudio"; GRAVA="timeout 3 parec -d lume_teste.monitor --format=s16le --rate=48000 --channels=2"
    echo "som: saída nula do PulseAudio (lume_teste)"
else echo "sem placa de som virtual nem PulseAudio: o som não é medido"; fi

pico() { # maior amostra (0..32767) de um arquivo S16_LE
    python3 -I -c 'import sys, array
a = array.array("h"); d = open(sys.argv[1], "rb").read(); a.frombytes(d[:len(d) // 2 * 2])
print(max((abs(x) for x in a), default=0))' "$1" 2>/dev/null || echo 0
}

R=0; RESUMO=""; n=0
for modo in $MODOS; do
    n=$((n + 1)); porta=$((9400 + n))
    echo; echo "================ jeito: $modo (porta $porta)"
    if [ "$modo" = cage ] && ! command -v cage > /dev/null; then
        echo "cage não instalado: pulado"; RESUMO="$RESUMO
$modo: pulado (sem cage)"; [ "$modo" = "$PADRAO" ] && R=1; continue
    fi
    export LUME_WEB_MODO=$modo LUME_WEB_PORTA=$porta LUME_WEB_PID="$T/$modo.pid" LUME_WEB_USUARIO= LUME_WEB_LOG="$T/chrome-$modo.log"
    perfil="$T/perfil-$modo"; som="$T/som-$modo.raw"
    LUME_TESTE_GRAVAR=""
    [ -n "$GRAVA" ] && LUME_TESTE_GRAVAR="$GRAVA > $som"
    export LUME_TESTE_GRAVAR
    e=0
    "$T/teste-web" "$CHROME" "$perfil" "$URL" deixar > "$T/saida1.txt" 2>&1 || e=1
    cat "$T/saida1.txt"
    if [ $e = 0 ]; then
        echo "--- o Lume fechou e abriu de novo"
        "$T/teste-web" "$CHROME" "$perfil" "$URL" completo > "$T/saida2.txt" 2>&1 || e=1
        cat "$T/saida2.txt"
        sobrou=$(pgrep -f "remote-debugging-port=$porta" | tr '\n' ' ')
        [ -n "$sobrou" ] && { echo "FALHOU: processos do Chrome ficaram para trás: $sobrou"; e=1; }
    else : > "$T/saida2.txt"; fi
    pkill -9 -f "remote-debugging-port=$porta" 2>/dev/null
    wv=$(sed -n 's/^WIDEVINE: //p' "$T/saida2.txt"); ctx=$(sed -n 's/^SOM-CONTEXTO: //p' "$T/saida2.txt")
    if [ -n "$PLACA" ] && [ -s "$som" ]; then
        p=$(pico "$som")
        if [ "$p" -gt 1000 ]; then s="TOCA ($PLACA, pico $p de 32767)"; else s="SILÊNCIO ($PLACA, pico $p)"; fi
    elif [ -n "$PLACA" ]; then s="sem gravação"
    else s="não medido (sem placa virtual)"; fi
    [ $e = 0 ] && f=ok || f=FALHOU
    RESUMO="$RESUMO
$modo: funcionamento=$f | Widevine: ${wv:-?} | som: $s | AudioContext: ${ctx:-?}"
    if [ $e != 0 ]; then
        echo "--- fim do log do Chrome ($modo)"; grep -v dbus "$T/chrome-$modo.log" 2>/dev/null | tail -n 40
        [ "$modo" = "$PADRAO" ] && R=1
    fi
    grep -iE 'alsa|audio|pulse|widevine|cdm' "$T/chrome-$modo.log" 2>/dev/null | head -n 15
done
kill $HTTP 2>/dev/null
echo; echo "================ resumo (jeito padrão: $PADRAO)$RESUMO"
rm -rf "$T"
[ $R = 0 ] && echo "ok: o jeito padrão passou" || echo "FALHOU: o jeito padrão ($PADRAO) não passou"
exit $R
