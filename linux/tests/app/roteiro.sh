#!/bin/sh
# O Lume de verdade, aberto numa tela virtual, sem rede, com um jogo inventado (tela verde) de Super Nintendo:
# abre o jogo pela aba Jogos, usa o menu do jogo (salvar com foto, carregar, cancelar e confirmar a saída) e passa por todas as abas.
# Uso (linux-app.yml): roteiro.sh LARGURAxALTURA PASTA-DAS-FOTOS      precisa de /app0 montado, do emulador snes9x2010 nele e de /data
set -u
TELA=$1; F=$2; mkdir -p "$F"; AQUI=$(cd "$(dirname "$0")/../.." && pwd); B="sh $AQUI/buildroot/overlay/usr/bin/lume-botao"; R=0; D=/data/lume-retro
falha() { echo "FALHOU ($TELA): $1"; R=1; }
ok() { echo "ok: $1"; }
rm -rf /data/lume /data/lume-retro /tmp/lume-aberto /tmp/lume-botao* /tmp/lume-foto; mkdir -p "$D" /data/lume/roms/snes
printf 'servidor=https://example.invalid\ntoken=inventado\n' > "$D/nuvem.txt"      # sem conta, a janela do convite cobre tudo; aqui não há rede
# Loja só com itens inventados: as listas que vêm no pacote saem desta cópia, para nenhuma foto mostrar catálogo
rm -f /app0/assets/misc/*.json; { printf '{"DATA":{'; for i in 1 2 3 4 5 6 7 8 9; do [ $i = 1 ] || printf ','; printf '"https://example.com/%s.sfc":{"name":"Inventado %s","console":"snes"}' $i $i; done; printf '}}'; } > "$D/archive-roms.json"
echo 1 > "$D/covers-ok"; printf 'tempos=1\n' > "$D/settings.txt"
# cor de fundo verde e fica parado; título e vetores como em linux/tests/jogadores/rom-snes.sh
Z() { head -c "$1" /dev/zero; }
{ printf '\251\217\215\000\041\251\000\215\041\041\251\340\215\042\041\251\003\215\042\041\251\017\215\000\041\200\376'; Z 32677; printf 'JOGO TESTE           '
  printf '\040\000\007\000\001\000\000\377\377\000\000'; Z 28; printf '\000\200'; Z 2; } > "/data/lume/roms/snes/Jogo Teste.sfc"
cp "/data/lume/roms/snes/Jogo Teste.sfc" "/data/lume/roms/snes/Outro Teste.sfc"

# Spotify completo de mentira (linux/app/compat/lume_spotify.h): o Chrome do runner abre esta página no lugar do
# open.spotify.com. Fundo magenta; o botão de tocar (mesmo data-testid do Spotify) cobre a página e troca o fundo para ciano.
SP=/tmp/lume-spotify-teste.html
cat > "$SP" <<EOS
<!doctype html><html><body style="margin:0;background:#ff00ff">
<div data-testid="control-button-playpause" style="position:fixed;inset:0" onclick="document.body.style.background=document.body.style.background=='rgb(0, 255, 255)'?'#ff00ff':'#00ffff'"></div>
</body></html>
EOS
printf 'tempos=1\nspotify=1\n' > "$D/settings.txt"
# TV ao vivo com canais inventados: vídeos gerados aqui (vermelho em HLS, azul em MPEG-TS) num servidor só dentro do
# unshare -n (127.0.0.1:8765). Uma lista vem por endereço (listas.txt), com um canal fora do ar; a outra é arquivo na pasta.
# Em Todos: 1 vermelho (HLS), 3 fora do ar, 2 azul (TS), 4 vermelho.
TV=/tmp/lume-iptv-teste; H=/tmp/lume-iptv-http; rm -rf "$TV" "$H"; mkdir -p "$TV" "$H/canal1"
ffmpeg -loglevel error -f lavfi -i color=c=red:size=640x360:rate=25 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 90 -c:v libx264 -preset ultrafast -g 25 -c:a aac -f hls -hls_time 2 -hls_list_size 0 "$H/canal1/index.m3u8"
ffmpeg -loglevel error -f lavfi -i color=c=blue:size=640x360:rate=25 -f lavfi -i sine=frequency=660:sample_rate=48000 -t 90 -c:v libx264 -preset ultrafast -g 25 -c:a aac -f mpegts "$H/canal2.ts"
printf '#EXTM3U\r\n#EXTINF:-1 group-title="Teste",Canal Teste 2\r\nhttp://127.0.0.1:8765/canal2.ts\r\n#EXTINF:-1 group-title="Teste",Canal Teste 4\r\nhttp://127.0.0.1:8765/canal1/index.m3u8\r\n' > "$TV/canais-teste.m3u"
printf '#EXTM3U\n#EXTINF:-1 group-title="Outro",Canal Teste 1\nhttp://127.0.0.1:8765/canal1/index.m3u8\n#EXTINF:-1 group-title="Outro",Canal Teste 3\nhttp://127.0.0.1:8765/nao-existe.m3u8\n' > "$H/lista.m3u"
echo "http://127.0.0.1:8765/lista.m3u" > "$TV/listas.txt"
CHROME=$(command -v google-chrome || command -v google-chrome-stable || echo /nao-tem-chrome); rm -rf /tmp/lume-spotify-perfil /tmp/lume-web.pid
Xvfb :8 -screen 0 "${TELA}x24" & XV=$!; sleep 2
sudo -E unshare -n sh -c 'ip link set lo up; (cd /tmp/lume-iptv-http && exec python3 -m http.server 8765 --bind 127.0.0.1 > /dev/null 2>&1 &); sleep 1; exec "$@"' sh sudo -u "$(id -un)" env DISPLAY=:8 LUME_IPTV_DIR=/tmp/lume-iptv-teste LUME_JANELA="$TELA" SDL_AUDIODRIVER=dummy LIBGL_ALWAYS_SOFTWARE=1 LUME_CHROME="$CHROME" LUME_SPOTIFY_URL="file://$SP" LUME_SPOTIFY_PERFIL=/tmp/lume-spotify-perfil LUME_WEB_PID=/tmp/lume-web.pid LUME_WEB_SANDBOX=0 /app0/lume > "$F/registro.txt" 2>&1 &
vivo() { pgrep -x lume > /dev/null; }
foto() { if $B foto > /dev/null; then convert /tmp/lume-tela.bmp "$F/$1.png"; else falha "sem foto em $1"; fi; }
# cor media de um pedaço (x% y% da tela): "verde" (jogando), "escurecido" (atrás do menu) ou "nao"
cor() { convert "$F/$1.png" -alpha off -gravity NorthWest -crop "2%x2%+$(identify -format "%[fx:int(w*$2/100)]" "$F/$1.png")+$(identify -format "%[fx:int(h*$3/100)]" "$F/$1.png")" +repage -resize '1x1!' -format '%[fx:(r<0.3&&b<0.3)?(g>0.8?2:(g>0.5?1:0)):0]' info: | sed 's/^2$/verde/; s/^1$/escurecido/; s/^0$/nao/'; }
menu() { $B "l3 r3" 0.4; sleep 1; }

sleep 9; vivo || falha "o Lume não abriu"
foto 01-jogos
$B direita; sleep 1; foto 02-jogos-outro; cmp -s "$F/01-jogos.png" "$F/02-jogos-outro.png" && falha "a estante não andou"
$B cruz; sleep 6; foto 03-jogo; [ "$(cor 03-jogo 50 50)" = verde ] && ok "o jogo abre pela estante" || falha "o jogo não apareceu"
menu; foto 04-menu; [ "$(cor 04-menu 55 50)" = escurecido ] && [ "$(cor 04-menu 30 90)" = nao ] && ok "menu em painel, com o jogo ao lado" || falha "menu do jogo"
$B baixo; $B cruz; sleep 1; foto 05-salvar; $B cruz; sleep 2
[ -n "$(find /data/lume/states -type f)" ] && ok "estado salvo" || falha "estado não foi salvo"
[ -n "$(find "$D/previas" -type f 2>/dev/null)" ] && ok "foto do estado guardada" || falha "estado sem foto"
foto 06-volta; [ "$(cor 06-volta 50 50)" = verde ] && ok "o jogo continua depois de salvar" || falha "o jogo não voltou"
menu; $B baixo 2; $B cruz; sleep 1; foto 07-carregar; $B cruz; sleep 2; foto 08-carregado; [ "$(cor 08-carregado 50 50)" = verde ] && ok "estado carregado" || falha "carregar estado"
# --- Spotify completo por cima do jogo: OPTIONS sozinho não abre; OPTIONS + SHARE abrem à direita e o jogo NÃO para
cpu() { awk '{ print $14 + $15 }' /proc/$(pgrep -x lume | head -n 1)/stat; }
mem() { awk '/^VmRSS/ { print $2 }' /proc/$(pgrep -x lume | head -n 1)/status; }
quadros() { tail -n +"$1" "$F/registro.txt" | sed -n 's/.*\[retro\] \([0-9]*\) quadros\/s do jogo.*/\1/p'; }   # do jogo, a cada 2 s
# cor média de um pedaço (x% y%): magenta, ciano ou nao (a página de mentira do Spotify)
corweb() { convert "$F/$1.png" -alpha off -gravity NorthWest -crop "2%x2%+$(identify -format "%[fx:int(w*$2/100)]" "$F/$1.png")+$(identify -format "%[fx:int(h*$3/100)]" "$F/$1.png")" +repage -resize '1x1!' -format '%[fx:(g<0.3&&r>0.7&&b>0.7)?2:((r<0.3&&g>0.7&&b>0.7)?1:0)]' info: | sed 's/^2$/magenta/; s/^1$/ciano/; s/^0$/nao/'; }
$B "options" 1.0; sleep 1; $B cruz; sleep 1; foto 08a-options
! grep -q 'painel aberto' "$F/registro.txt" && ok "só OPTIONS não abre o painel" || falha "o painel abriu só com OPTIONS"
c0=$(cpu); m0=$(mem); sleep 5; c1=$(cpu); m1=$(mem)
L=$(wc -l < "$F/registro.txt"); $B "options touchpad" 0.5; sleep 4; foto 08b-painel
[ "$(corweb 08b-painel 80 50)" = magenta ] && [ "$(cor 08b-painel 25 50)" = verde ] && grep -q 'painel aberto pelo controle' "$F/registro.txt" \
    && ok "OPTIONS + SHARE abrem o Spotify à direita, por cima do jogo (o jogo continua na tela)" || falha "painel do Spotify não apareceu (direita: $(corweb 08b-painel 80 50))"
c2=$(cpu); m2=$(mem); sleep 5; c3=$(cpu); m3=$(mem)
E=$(grep -nF '[spotify] jogo em espera' "$F/registro.txt" | tail -n 1 | cut -d: -f1)
q=$(quadros $((${E:-$L} + 1)) | tr '\n' ' '); n=$(echo "$q" | awk '{ k = 0; for (i = 1; i <= NF; i++) if ($i >= 50) k++; print k }')
[ "${n:-0}" -eq 0 ] && grep -qF '[spotify] jogo em espera' "$F/registro.txt" && ok "com o painel aberto o jogo fica em espera (tela parada atrás, o painel com o processador)" || falha "o jogo continuou rodando com o painel aberto: $q"
$B quadrado; sleep 2; foto 08c-tocar
[ "$(corweb 08c-tocar 80 50)" = ciano ] && ok "Quadrado aperta o tocar da página" || falha "Quadrado não chegou na página ($(corweb 08c-tocar 80 50))"
$B cruz; sleep 2; foto 08d-clique
[ "$(corweb 08d-clique 80 50)" = magenta ] && ok "X clica na página onde está o ponteiro" || falha "o clique não chegou na página ($(corweb 08d-clique 80 50))"
$B r3; sleep 3; foto 08d2-ampliado
[ "$(corweb 08d2-ampliado 25 50)" = magenta ] && [ "$(corweb 08d2-ampliado 80 50)" = magenta ] && grep -qF '[spotify] ampliado' "$F/registro.txt"     && ok "R3 amplia o Spotify para quase a tela toda" || falha "R3 não ampliou ($(corweb 08d2-ampliado 25 50))"
$B r3; sleep 3; foto 08d3-painel
[ "$(cor 08d3-painel 25 50)" = verde ] && [ "$(corweb 08d3-painel 80 50)" = magenta ] && ok "R3 de novo volta ao painel lateral (o jogo aparece de novo)" || falha "R3 não voltou ao painel"
$B "options touchpad" 0.5; sleep 2; foto 08e-escondeu
[ "$(corweb 08e-escondeu 80 50)" = nao ] && [ "$(cor 08e-escondeu 25 50)" = verde ] && grep -q 'painel escondido' "$F/registro.txt" \
    && ok "a mesma combinação esconde o painel e devolve o controle ao jogo" || falha "o painel não escondeu"
sleep 5; C=$(grep -nF '[spotify] jogo continua' "$F/registro.txt" | tail -n 1 | cut -d: -f1)
q=$(quadros $((${C:-99999} + 1)) | tr '\n' ' ')
[ -n "$C" ] && [ "$(echo "$q" | awk '{ k = 0; for (i = 1; i <= NF; i++) if ($i >= 50) k++; print k }')" -ge 1 ] \
    && ok "escondido o painel, o jogo continua de onde estava ($q quadros/s)" || falha "o jogo não voltou depois de esconder o painel: $q"
vivo || falha "o Lume caiu com o painel"
pgrep -f "lume-spotify-teste.html" > /dev/null && ok "escondido, o navegador continua aberto (a música não para)" || falha "o navegador fechou ao esconder o painel"
# medida no runner do GitHub (processador de software): serve para comparar fechado x aberto, não é o Bartop
echo "medida ($TELA): Lume com o jogo, 5 s: painel fechado $((c1 - c0)) tiques de CPU, $m1 kB; painel aberto $((c3 - c2)) tiques, $m3 kB (1 tique = 10 ms)" | tee -a "$F/medida.txt"
menu; $B cima; $B cruz; sleep 1; foto 09-sair; $B cruz; sleep 1; foto 10-cancelou; [ "$(cor 10-cancelou 55 50)" = escurecido ] && ok "Cancelar não sai do jogo" || falha "Cancelar saiu do jogo"
$B cruz; sleep 1; $B esquerda; $B cruz; sleep 3; foto 11-jogos; [ "$(cor 11-jogos 50 50)" = nao ] && ok "Sair volta para o Lume" || falha "não saiu do jogo"
vivo || falha "o Lume caiu ao sair do jogo"
# --- Spotify no menu: o mesmo painel por cima da estante (a foto pega o quadro inteiro, com o painel)
$B "options touchpad" 0.5; sleep 3; foto 11a-menu-spotify
[ "$(corweb 11a-menu-spotify 80 50)" != nao ] && grep -q 'painel aberto no menu' "$F/registro.txt"     && ok "OPTIONS + SHARE abrem o Spotify também no menu" || falha "o painel não apareceu no menu ($(corweb 11a-menu-spotify 80 50))"
$B "options touchpad" 0.5; sleep 2; foto 11b-menu-escondeu
[ "$(corweb 11b-menu-escondeu 80 50)" = nao ] && ok "no menu, a mesma combinação esconde o painel" || falha "o painel não escondeu no menu"
n=12; for a in loja tv-ao-vivo emuladores tv downloads comunidade ajustes jogos; do $B r1; sleep 1; foto "$n-$a"; n=$((n + 1)); done
[ -e /run/lume-proximo ] && falha "passar pela aba TV abriu algo sozinho" || ok "aba TV na volta das abas, sem abrir nada sozinha"
# --- TV ao vivo: prévia, tela cheia, troca de canal (HLS e TS), canal fora do ar e o Spotify por cima
corTv() { convert "$F/$1.png" -alpha off -gravity NorthWest -crop "2%x2%+$(identify -format "%[fx:int(w*$2/100)]" "$F/$1.png")+$(identify -format "%[fx:int(h*$3/100)]" "$F/$1.png")" +repage -resize '1x1!' -format '%[fx:(r>0.6&&g<0.3&&b<0.3)?2:((b>0.6&&r<0.3&&g<0.3)?1:0)]' info: | sed 's/^2$/vermelho/; s/^1$/azul/; s/^0$/nao/'; }
grep -qF '[iptv] 2 lista(s), 4 itens: 4 ao vivo, 0 filmes, 0 episódios' "$F/registro.txt" && ok "TV ao vivo leu a lista por endereço e a do arquivo (4 canais)" || falha "TV ao vivo não leu as listas: $(grep -F '[iptv]' "$F/registro.txt" | head -n 3)"
$B r1; $B r1; sleep 1; $B cruz; sleep 8; foto 20-tv-previa      # Jogos -> Loja -> aba TV; X entra no modo TV; a prévia do Canal Teste 1 começa depois de 1 s
[ "$(corTv 20-tv-previa 78 33)" = vermelho ] && grep -qF '[iptv] primeiro quadro' "$F/registro.txt" && ok "a prévia toca o canal HLS em que o foco parou" || falha "sem prévia do canal ($(corTv 20-tv-previa 78 33))"
$B cruz; sleep 3; foto 21-tv-cheia
[ "$(corTv 21-tv-cheia 50 45)" = vermelho ] && ok "X abre o canal em tela cheia" || falha "a tela cheia não mostra o canal ($(corTv 21-tv-cheia 50 45))"
$B baixo; sleep 6; foto 22-tv-fora-do-ar
grep -qF '[iptv] canal não abriu' "$F/registro.txt" && ok "canal fora do ar: aviso na tela, sem travar" || falha "o canal fora do ar não avisou"
$B baixo; sleep 8; foto 23-tv-canal-ts
[ "$(corTv 23-tv-canal-ts 50 45)" = azul ] && ok "baixo troca para o canal MPEG-TS" || falha "a troca de canal não mostrou o canal TS ($(corTv 23-tv-canal-ts 50 45))"
$B "options touchpad" 0.5; sleep 3; foto 24-tv-spotify
[ "$(corweb 24-tv-spotify 80 50)" != nao ] && ok "o Spotify abre por cima da TV" || falha "o Spotify não abriu por cima da TV"
$B "options touchpad" 0.5; sleep 2; $B bola; sleep 1; $B l1; $B l1; sleep 2
grep -F '[iptv]' "$F/registro.txt" | head -n 12
for i in 1 2 3 4 5 6; do $B direita 3; $B esquerda 3; done; sleep 1      # movimento para a medição de fluidez
vivo || falha "o Lume caiu"
grep '^quadros' "$D/fluidez.txt" 2>/dev/null || falha "a medição de fluidez não gravou"
[ -e /tmp/lume-aberto ] || falha "a abertura não marcou que já passou"
pkill -f lume-spotify-teste.html 2> /dev/null; sudo pkill -f "http.server 8765" 2> /dev/null; sudo pkill -TERM -x lume; i=0; while vivo && [ $i -lt 10 ]; do sleep 1; i=$((i + 1)); done; vivo && { falha "não fechou"; sudo pkill -KILL -x lume; }
kill $XV; wait 2>/dev/null
grep -v -E 'https?://' "$F/registro.txt" > "$F/r"; mv "$F/r" "$F/registro.txt"; grep -E '\[retro\] (ritmo|imagem)|\[queda\]|threads' "$F/registro.txt"
exit $R
