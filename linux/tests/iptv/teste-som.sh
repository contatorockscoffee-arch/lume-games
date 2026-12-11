#!/bin/sh
# Som da TV ao vivo sem estalos num canal pesado (1080i, AC3 5.1) com a máquina lenta: ver teste-som.cpp.
# O canal é inventado (ffmpeg testsrc2 + tom de 440 Hz) e servido "ao vivo" (no ritmo do relógio) só no próprio computador.
set -e
R=$(cd "$(dirname "$0")/../../.." && pwd); C="$R/linux/app/compat"; T=$(mktemp -d); SRV=""
trap 'if [ -n "$SRV" ]; then kill $SRV 2>/dev/null || true; fi; rm -rf "$T"' EXIT
AV=$(pkg-config --cflags --libs libavformat libavcodec libavutil libswscale libswresample)
g++ -O2 -g -std=gnu++17 -w -DLUME_LINUX -I "$C" -I "$R/ps4/SDL2" -o "$T/som" \
    "$R/linux/tests/iptv/teste-som.cpp" "$C/lume_iptv.cpp" "$C/lume_m3u.cpp" "$C/lume_iptv_conta.cpp" "$C/stb_image_impl.cpp" \
    -Wl,--wrap=sws_scale $AV -lcurl -lpthread -lm
S=40   # segundos de canal
ffmpeg -loglevel error -f lavfi -i "testsrc2=size=1920x1080:rate=25" -f lavfi -i "sine=frequency=440:sample_rate=48000" -t $S \
    -c:v libx264 -preset ultrafast -flags +ildct+ilme -x264opts tff=1 -g 50 -b:v 6M -pix_fmt yuv420p \
    -af "pan=5.1|c0=c0|c1=c0|c2=c0|c3=c0|c4=c0|c5=c0" -c:a ac3 -b:a 384k -f mpegts "$T/canal.ts"
P=$((20000 + $$ % 20000))
ffmpeg -loglevel error -re -i "$T/canal.ts" -c copy -f mpegts -listen 1 "http://127.0.0.1:$P/canal.ts" & SRV=$!
sleep 1
mkdir -p "$T/tv"; r=0
LUME_IPTV_DIR="$T/tv" "$T/som" "http://127.0.0.1:$P/canal.ts" 25 > "$T/saida.txt" 2>&1 || r=$?
cat "$T/saida.txt"; echo "(o teste saiu com $r)"
# filme: pausa e pulos no arquivo do canal (como um filme da lista)
r2=0; LUME_IPTV_DIR="$T/tv" TESTE_SOM_MAQUINA_REAL=1 "$T/som" "$T/canal.ts" 0 controles > "$T/filme.txt" 2>&1 || r2=$?
cat "$T/filme.txt"; echo "(o teste do filme saiu com $r2)"; [ $r -eq 0 ] && r=$r2
cat "$T/filme.txt" >> "$T/saida.txt"
# o registro nunca mostra endereço de canal
if grep -F "[iptv]" "$T/saida.txt" | grep -qE "https?://|127\.0\.0\.1"; then echo "FALHOU: endereço de canal no registro"; exit 1; fi
exit $r
