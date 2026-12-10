#!/bin/sh
# Teste do Chrome fora da tela (linux/app/compat/lume_web.cpp) com o Google Chrome de verdade e uma página inventada
# servida em 127.0.0.1 (nada de Spotify, nada de login). Roda no runner ubuntu do GitHub (job "web" do linux-app.yml).
#   1. o "Lume" sobe o Chrome, vê o primeiro quadro e sai sem fechar;
#   2. outro "Lume" reaproveita o mesmo Chrome e confere quadro, clique, texto, tecla, roda, JS, navegação, parar os
#      quadros, Widevine, som e lume_web_parar (sem nenhum processo do Chrome sobrando).
# Som: grava a saída de som enquanto a página toca um tom. Placa virtual do ALSA (snd-aloop) se houver; senão a saída
# nula do PulseAudio "lume_teste" (o workflow cria). Sem placa nenhuma o Chrome usa saída falsa: aí o som não é medido.
# Uso: sh linux/tests/web/teste-web.sh   (CHROME=caminho troca o navegador)
set -u
AQUI=$(cd "$(dirname "$0")" && pwd); COMPAT=$(cd "$AQUI/../../app/compat" && pwd)
T=$(mktemp -d)
if [ -z "${CHROME:-}" ]; then
    if [ -x /opt/google/chrome/chrome ]; then CHROME=/opt/google/chrome/chrome; else CHROME=$(command -v google-chrome || true); fi
fi
[ -x "$CHROME" ] || { echo "FALHOU: sem Google Chrome ($CHROME)"; exit 1; }
echo "Chrome: $("$CHROME" --version 2>/dev/null)"

g++ -O2 -std=gnu++17 -fno-exceptions -Wall -I"$COMPAT" -o "$T/teste-web" "$AQUI/teste-web.cpp" "$COMPAT/lume_web.cpp" \
    "$COMPAT/stb_image_impl.cpp" -lpthread || { echo "FALHOU: não compilou"; exit 1; }

python3 -m http.server 8765 --bind 127.0.0.1 --directory "$AQUI" > "$T/http.txt" 2>&1 &
HTTP=$!
sleep 1
URL=http://127.0.0.1:8765/pagina.html

PLACA=""; GRAVA=""
if aplay -l 2>/dev/null | grep -q Loopback; then
    PLACA="ALSA"; GRAVA="arecord -q -D plughw:Loopback,1,0 -f S16_LE -r 48000 -c 2 -d 3"
elif pactl list short sinks 2>/dev/null | grep -q lume_teste; then
    PLACA="PulseAudio"; GRAVA="timeout 3 parec -d lume_teste.monitor --format=s16le --rate=48000 --channels=2"
fi
echo "saída de som para gravar: ${PLACA:-nenhuma (o som não é medido)}"

pico() { # maior amostra (0..32767) de um arquivo S16_LE
    python3 -I -c 'import sys, array
a = array.array("h"); d = open(sys.argv[1], "rb").read(); a.frombytes(d[:len(d) // 2 * 2])
print(max((abs(x) for x in a), default=0))' "$1" 2>/dev/null || echo 0
}

porta=9401; R=0
export LUME_WEB_PORTA=$porta LUME_WEB_PID="$T/lume-web.pid" LUME_WEB_USUARIO= LUME_WEB_LOG="$T/chrome.log"
LUME_TESTE_GRAVAR=""; [ -n "$GRAVA" ] && LUME_TESTE_GRAVAR="$GRAVA > $T/som.raw"
export LUME_TESTE_GRAVAR
"$T/teste-web" "$CHROME" "$T/perfil" "$URL" deixar 2>&1 || R=1
if [ $R = 0 ]; then
    echo "--- o Lume fechou e abriu de novo"
    "$T/teste-web" "$CHROME" "$T/perfil" "$URL" completo > "$T/saida.txt" 2>&1 || R=1
    cat "$T/saida.txt"
    sobrou=$(pgrep -f "remote-debugging-port=$porta" | tr '\n' ' ')
    if [ -n "$sobrou" ]; then echo "FALHOU: processos do Chrome ficaram para trás: $sobrou"; R=1; else echo "ok: nenhum processo do Chrome sobrou"; fi
    grep -q '^WIDEVINE: RESOLVEU' "$T/saida.txt" && echo "ok: Widevine disponível" || { echo "FALHOU: Widevine"; R=1; }
    if [ -n "$PLACA" ]; then
        p=0; [ -s "$T/som.raw" ] && p=$(pico "$T/som.raw")
        if [ "$p" -gt 1000 ]; then echo "ok: SOM TOCA de verdade ($PLACA, pico $p de 32767)"
        else echo "FALHOU: SOM em silêncio ($PLACA, pico $p)"; R=1; fi
    fi
fi
pkill -9 -f "remote-debugging-port=$porta" 2>/dev/null
kill $HTTP 2>/dev/null
if [ $R != 0 ]; then echo "--- fim do log do Chrome"; grep -v dbus "$T/chrome.log" 2>/dev/null | tail -n 40; fi
sleep 1; rm -rf "$T"
[ $R = 0 ] && echo "ok: Chrome fora da tela funcionando" || echo "FALHOU: Chrome fora da tela"
exit $R
