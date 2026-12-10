#!/bin/sh
# lume-spotify, lume-audio (mistura só com o Spotify ligado), lume-tv e o S95lume, com dados inventados e sem rede.
# Uso: sh linux/tests/spotify/teste-scripts.sh            (roda também em linux/tests/test-linux-config.sh)
set -u
AQUI=$(cd "$(dirname "$0")" && pwd); LX=$(cd "$AQUI/../../buildroot" && pwd); B="$LX/overlay/usr/bin"
T=$(mktemp -d); R=0
falha() { echo "FALHOU: $1"; R=1; }
ok() { echo "ok: $1"; }

# ---- lume-spotify
mkdir -p "$T/run" "$T/tv"; S="$T/settings.txt"; printf 'tema=0\n' > "$S"
printf '#!/bin/sh\nexec sleep 60\n' > "$T/spotifyd"; chmod +x "$T/spotifyd" "$AQUI/dbus-send"
printf '#!/bin/sh\necho "$*" >> %s/audio.txt\n' "$T" > "$T/lume-audio"; chmod +x "$T/lume-audio"
export LUME_SETTINGS="$S" LUME_TV_DIR="$T/tv" LUME_RUN="$T/run" LUME_DBUS_SEND="$AQUI/dbus-send" LUME_SPOTIFYD="$T/spotifyd" LUME_AUDIO="$T/lume-audio" DBUS_REGISTRO="$T/dbus.txt"
LS="sh $B/lume-spotify"
e=$($LS estado); echo "$e" | grep -qx ligado=0 && echo "$e" | grep -q '^aviso=.*Ajustes' && ok "desligado: o painel diz para ligar em Ajustes" || falha "estado desligado: $e"
$LS boot; [ ! -s "$T/run/lume-spotifyd.pid" ] && ok "boot com spotify=0 não liga nada" || falha "boot ligou sem a pessoa pedir"
$LS ligar; sleep 1
grep -qx spotify=1 "$S" && ok "ligar grava spotify=1 no settings.txt do Lume" || falha "ligar não gravou a escolha"
grep -qx aplicar "$T/audio.txt" && ok "ligar acerta o som (lume-audio aplicar)" || falha "ligar não chamou o lume-audio"
kill -0 "$(cat "$T/run/lume-spotifyd.pid")" 2>/dev/null && ok "ligar abre o spotifyd" || falha "o spotifyd não abriu"
grep -q 'device_name = "Lume Bartop"' "$T/run/lume-spotifyd.conf" && grep -q 'use_mpris = true' "$T/run/lume-spotifyd.conf" && grep -q 'dbus_type = "system"' "$T/run/lume-spotifyd.conf" \
    && ok "configuração: Lume Bartop, MPRIS no barramento do sistema" || falha "configuração do spotifyd"
grep -qiE 'password|username|senha' "$T/run/lume-spotifyd.conf" && falha "a configuração tem senha ou usuário" || ok "nenhuma senha na configuração"
e=$($LS estado); echo "$e" | grep -qx ligado=1 && echo "$e" | grep -qx conectado=0 && echo "$e" | grep -q '^aviso=.*Lume Bartop' \
    && ok "ligado sem celular: explica como escolher o Lume Bartop" || falha "estado sem celular: $e"
export SPOTIFYD_NO_BARRAMENTO=1
e=$($LS estado)
echo "$e" | grep -qx conectado=1 && echo "$e" | grep -qx tocando=1 && echo "$e" | grep -qx volume=60 \
    && echo "$e" | grep -qx 'titulo=Música Teste (ao vivo)' && echo "$e" | grep -qx 'artista=Artista Inventado' \
    && ok "tocando: música, artista, volume e situação pelo MPRIS" || falha "estado tocando: $e"
: > "$T/dbus.txt"; $LS proxima; $LS anterior; $LS tocar
grep -q 'spotifyd.instance4242 /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player.Next' "$T/dbus.txt" \
    && grep -q 'Player.Previous' "$T/dbus.txt" && grep -q 'Player.PlayPause' "$T/dbus.txt" && ok "próxima, anterior e tocar/pausar pelo MPRIS" || falha "comandos MPRIS: $(cat "$T/dbus.txt")"
$LS mais; grep -q 'string:Volume variant:double:0.65' "$T/dbus.txt" && ok "mais: volume 60% -> 65%" || falha "volume não subiu"
$LS menos; grep -q 'string:Volume variant:double:0.55' "$T/dbus.txt" && ok "menos: volume 60% -> 55%" || falha "volume não desceu"
grep -qE 'api\.spotify|https?://' "$B/lume-spotify" && falha "lume-spotify fala com a internet" || ok "controle só local (sem Web API)"
$LS desligar; sleep 1
grep -qx spotify=0 "$S" && [ ! -e "$T/run/lume-spotifyd.pid" ] && ok "desligar fecha o spotifyd e grava spotify=0" || falha "desligar"
unset SPOTIFYD_NO_BARRAMENTO

# ---- lume-audio: mistura (dmix) só com o Spotify ligado
mkdir -p "$T/etc"; printf 'card 0: PCH [HDA Intel PCH], device 0: VT1708S Analog [VT1708S Analog]\n' > "$T/aplay"
LA="env LUME_AUDIO_ETC=$T/etc APLAY_L=$T/aplay LUME_SETTINGS=$S sh $B/lume-audio"
printf 'spotify=0\n' > "$S"; $LA p2 > /dev/null
grep -q 'type dmix' "$T/etc/asound.conf" && falha "Spotify desligado: o som não deveria passar pela mistura" || ok "Spotify desligado: som direto na placa, como antes"
printf 'spotify=1\n' > "$S"; $LA aplicar > /dev/null
grep -q 'type dmix' "$T/etc/asound.conf" && grep -q 'pcm "hw:PCH,0"' "$T/etc/asound.conf" && grep -q 'ipc_perm 0666' "$T/etc/asound.conf" && grep -q 'slave.pcm "lumemistura"' "$T/etc/asound.conf" \
    && ok "Spotify ligado: jogo e Spotify misturados na P2 (dmix)" || falha "mistura do som: $(cat "$T/etc/asound.conf")"
grep -q 'period_size 256' "$T/etc/asound.conf" && grep -q 'buffer_size 1024' "$T/etc/asound.conf" && ok "mistura com a folga de som do Lume (256 x 4)" || falha "período da mistura"

# ---- lume-tv
LT="sh $B/lume-tv"
[ "$($LT servico netflix)" = "mouse https://www.netflix.com/browse" ] && [ "$($LT servico youtube)" = "tv https://www.youtube.com/tv" ] \
    && [ "$($LT servico disney | cut -d' ' -f1)" = mouse ] && [ "$($LT servico prime | cut -d' ' -f1)" = mouse ] && [ "$($LT servico max | cut -d' ' -f1)" = mouse ] \
    && ok "cinco serviços: YouTube no modo TV, os outros com ponteiro" || falha "lume-tv servico"
$LT servico inventado > /dev/null 2>&1 && falha "serviço desconhecido deveria falhar" || ok "serviço desconhecido é recusado"
[ "$($LT navegador estado)" = nao-instalado ] && ok "navegador: começa não instalado" || falha "estado do navegador"
mkdir -p "$T/tv/chrome/opt/google/chrome"; printf '#!/bin/sh\n' > "$T/tv/chrome/opt/google/chrome/chrome"; chmod +x "$T/tv/chrome/opt/google/chrome/chrome"; echo 131.0.0.0-1 > "$T/tv/chrome/versao"
[ "$($LT navegador estado)" = "instalado 131.0.0.0-1" ] && ok "navegador: instalado e versão" || falha "estado do navegador instalado"
grep -q 'dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb' "$B/lume-tv" && ok "o Chrome vem do Google, baixado no aparelho" || falha "endereço do Chrome"
grep -q -- '--kiosk' "$B/lume-tv" && grep -q 'WidevineCdm' "$B/lume-tv" && ok "quiosque e Widevine conferido" || falha "quiosque/Widevine"
grep -q 'su -s /bin/sh "$USUARIO"' "$B/lume-tv" && ok "o navegador não roda como root" || falha "navegador como root"
grep -qiE 'password=|senha=' "$B/lume-tv" && falha "lume-tv guarda senha" || ok "nenhuma senha no lume-tv"

# ---- S95lume: a volta do Modo TV não conta como falha de atualização
grep -q '/run/lume-proximo' "$LX/overlay/etc/init.d/S95lume" && awk '/lume-proximo/ { p = 1 } p && /continue/ { c = 1 } p && /lume-atualizacao fechou/ && !c { e = 1 } END { exit !(c && !e) }' "$LX/overlay/etc/init.d/S95lume" \
    && ok "S95lume: depois do Modo TV o Lume volta sem contar como falha" || falha "S95lume não trata o Modo TV"
for f in usr/bin/lume-spotify usr/bin/lume-tv etc/init.d/S60lume-tv; do grep -q "$f" "$LX/post-build.sh" || falha "post-build sem chmod de $f"; done
grep -q "tv:x:1001" "$LX/post-build.sh" && ok "post-build cria o usuário tv" || falha "usuário tv"

pkill -f "$T/spotifyd" 2>/dev/null; rm -rf "$T"
[ $R = 0 ] && echo "scripts do Modo TV: tudo certo"
exit $R
