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

# Spotify de mentira para o painel (linux/app/compat/lume_spotify.h): anota cada pedido e responde uma música inventada
SP=/tmp/lume-spotify-teste; rm -f "$SP.txt"
cat > "$SP" <<EOS
#!/bin/sh
echo "\$1" >> $SP.txt
[ "\$1" = estado ] && printf 'ligado=1\nconectado=1\ntocando=1\nvolume=40\ntitulo=Musica Teste\nartista=Artista Inventado\n'
exit 0
EOS
chmod +x "$SP"
Xvfb :8 -screen 0 "${TELA}x24" & XV=$!; sleep 2
sudo -E unshare -n sudo -u "$(id -un)" env DISPLAY=:8 LUME_JANELA="$TELA" SDL_AUDIODRIVER=dummy LIBGL_ALWAYS_SOFTWARE=1 LUME_SPOTIFY="$SP" /app0/lume > "$F/registro.txt" 2>&1 &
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
# --- painel do Spotify por cima do jogo: L1 + L2 + R1 + R2 sozinhos não abrem; com X e Bola, abre e o jogo NÃO para
cpu() { awk '{ print $14 + $15 }' /proc/$(pgrep -x lume | head -n 1)/stat; }
mem() { awk '/^VmRSS/ { print $2 }' /proc/$(pgrep -x lume | head -n 1)/status; }
quadros() { tail -n +"$1" "$F/registro.txt" | sed -n 's/.*\[retro\] \([0-9]*\) quadros\/s do jogo.*/\1/p'; }   # do jogo, a cada 2 s
$B "l1 l2 r1 r2" 1.0; sleep 1; foto 08a-quatro
[ "$(cor 08a-quatro 50 85)" = verde ] && ! grep -q 'painel aberto' "$F/registro.txt" \
    && ok "só L1 + L2 + R1 + R2 não abrem o painel" || falha "o painel abriu só com os gatilhos"
c0=$(cpu); m0=$(mem); sleep 5; c1=$(cpu); m1=$(mem)
L=$(wc -l < "$F/registro.txt"); $B "l1 l2 r1 r2 cruz bola" 0.5; sleep 2; foto 08b-painel
[ "$(cor 08b-painel 50 85)" = nao ] && [ "$(cor 08b-painel 50 40)" = verde ] && grep -q 'painel aberto pelo controle' "$F/registro.txt" \
    && ok "os 6 botões abrem o painel por cima do jogo (o jogo continua na tela)" || falha "painel do Spotify não apareceu"
grep -q '^estado' "$SP.txt" 2>/dev/null && ok "o painel pergunta a música ao lume-spotify" || falha "o painel não leu o Spotify"
c2=$(cpu); m2=$(mem); sleep 5; c3=$(cpu); m3=$(mem)
q=$(quadros $((L + 1)) | tr '\n' ' '); n=$(echo "$q" | awk '{ k = 0; for (i = 1; i <= NF; i++) if ($i >= 50) k++; print k }')
[ "${n:-0}" -ge 2 ] && ok "com o painel aberto o jogo segue a $(echo $q | awk '{ print $NF }') quadros/s (não pausou)" || falha "o jogo parou com o painel aberto: $q"
$B cruz; sleep 0.5; $B direita; sleep 0.5; $B cima; sleep 1
grep -q '^tocar' "$SP.txt" && grep -q '^proxima' "$SP.txt" && grep -q '^mais' "$SP.txt" && ok "X, direita e cima chegam ao Spotify" || falha "comandos do painel: $(tr '\n' ' ' < "$SP.txt")"
$B "l1 l2 r1 r2 cruz bola" 0.5; sleep 2; foto 08c-fechou
[ "$(cor 08c-fechou 50 85)" = verde ] && grep -q 'painel fechado' "$F/registro.txt" && ok "a mesma combinação fecha o painel e devolve o controle ao jogo" || falha "o painel não fechou"
vivo || falha "o Lume caiu com o painel"
n0=$(grep -c '^estado' "$SP.txt"); sleep 3; [ "$(grep -c '^estado' "$SP.txt")" = "$n0" ] && ok "painel fechado: o Lume não consulta o Spotify" || falha "painel fechado ainda consulta o Spotify"
# medida no runner do GitHub (processador de software): serve para comparar fechado x aberto, não é o Bartop
echo "medida ($TELA): Lume com o jogo, 5 s: painel fechado $((c1 - c0)) tiques de CPU, $m1 kB; painel aberto $((c3 - c2)) tiques, $m3 kB (1 tique = 10 ms)" | tee -a "$F/medida.txt"
menu; $B cima; $B cruz; sleep 1; foto 09-sair; $B cruz; sleep 1; foto 10-cancelou; [ "$(cor 10-cancelou 55 50)" = escurecido ] && ok "Cancelar não sai do jogo" || falha "Cancelar saiu do jogo"
$B cruz; sleep 1; $B esquerda; $B cruz; sleep 3; foto 11-jogos; [ "$(cor 11-jogos 50 50)" = nao ] && ok "Sair volta para o Lume" || falha "não saiu do jogo"
vivo || falha "o Lume caiu ao sair do jogo"
n=12; for a in loja emuladores tv downloads comunidade ajustes jogos; do $B r1; sleep 1; foto "$n-$a"; n=$((n + 1)); done
[ -e /run/lume-proximo ] && falha "passar pela aba TV abriu algo sozinho" || ok "aba TV na volta das abas, sem abrir nada sozinha"
for i in 1 2 3 4 5 6; do $B direita 3; $B esquerda 3; done; sleep 1      # movimento para a medição de fluidez
vivo || falha "o Lume caiu"
grep '^quadros' "$D/fluidez.txt" 2>/dev/null || falha "a medição de fluidez não gravou"
[ -e /tmp/lume-aberto ] || falha "a abertura não marcou que já passou"
sudo pkill -TERM -x lume; i=0; while vivo && [ $i -lt 10 ]; do sleep 1; i=$((i + 1)); done; vivo && { falha "não fechou"; sudo pkill -KILL -x lume; }
kill $XV; wait 2>/dev/null
grep -v -E 'https?://' "$F/registro.txt" > "$F/r"; mv "$F/r" "$F/registro.txt"; grep -E '\[retro\] (ritmo|imagem)|\[queda\]|threads' "$F/registro.txt"
exit $R
