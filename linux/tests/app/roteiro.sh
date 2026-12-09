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

Xvfb :8 -screen 0 "${TELA}x24" & XV=$!; sleep 2
sudo -E unshare -n sudo -u "$(id -un)" env DISPLAY=:8 LUME_JANELA="$TELA" SDL_AUDIODRIVER=dummy LIBGL_ALWAYS_SOFTWARE=1 /app0/lume > "$F/registro.txt" 2>&1 &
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
menu; $B cima; $B cruz; sleep 1; foto 09-sair; $B cruz; sleep 1; foto 10-cancelou; [ "$(cor 10-cancelou 55 50)" = escurecido ] && ok "Cancelar não sai do jogo" || falha "Cancelar saiu do jogo"
$B cruz; sleep 1; $B esquerda; $B cruz; sleep 3; foto 11-jogos; [ "$(cor 11-jogos 50 50)" = nao ] && ok "Sair volta para o Lume" || falha "não saiu do jogo"
vivo || falha "o Lume caiu ao sair do jogo"
n=12; for a in loja emuladores downloads comunidade ajustes jogos; do $B r1; sleep 1; foto "$n-$a"; n=$((n + 1)); done
for i in 1 2 3 4 5 6; do $B direita 3; $B esquerda 3; done; sleep 1      # movimento para a medição de fluidez
vivo || falha "o Lume caiu"
grep '^quadros' "$D/fluidez.txt" 2>/dev/null || falha "a medição de fluidez não gravou"
[ -e /tmp/lume-aberto ] || falha "a abertura não marcou que já passou"
sudo pkill -TERM -x lume; i=0; while vivo && [ $i -lt 10 ]; do sleep 1; i=$((i + 1)); done; vivo && { falha "não fechou"; sudo pkill -KILL -x lume; }
kill $XV; wait 2>/dev/null
grep -v -E 'https?://' "$F/registro.txt" > "$F/r"; mv "$F/r" "$F/registro.txt"; grep -E '\[retro\] (ritmo|imagem)|\[queda\]|threads' "$F/registro.txt"
exit $R
