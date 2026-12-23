#!/bin/sh
# Roda no fim da montagem do sistema (TARGET_DIR e BINARIES_DIR vêm do Buildroot).
set -eu

HERE=$(dirname "$0")

# Menu de boot e primeiro estágio do GRUB (o genimage precisa do boot.img)
cp -f "$HERE/grub.cfg" "$TARGET_DIR/boot/grub/grub.cfg"
cp -f "$TARGET_DIR/lib/grub/i386-pc/boot.img" "$BINARIES_DIR"

# O Git não guarda permissões de forma confiável: acertamos aqui.
chmod 0755 "$TARGET_DIR/etc/init.d/S46lume-rede" "$TARGET_DIR/usr/bin/lume-rede" "$TARGET_DIR/usr/bin/lume-wifi"
chmod 0755 "$TARGET_DIR/etc/init.d/S99lume-diag" "$TARGET_DIR/usr/bin/lume-diag-report" \
    "$TARGET_DIR/etc/init.d/S30lume-audio" "$TARGET_DIR/usr/bin/lume-audio" \
    "$TARGET_DIR/etc/init.d/S95lume" "$TARGET_DIR/usr/bin/lume-instalar-ssd" \
    "$TARGET_DIR/etc/init.d/S41lume-bluetooth" "$TARGET_DIR/usr/bin/lume-parear-controle" \
    "$TARGET_DIR/etc/init.d/S05lume-disco" "$TARGET_DIR/usr/bin/lume-crescer-disco" "$TARGET_DIR/usr/bin/lume-atualizar-sistema" \
    "$TARGET_DIR/usr/bin/lume-botao" "$TARGET_DIR/usr/bin/lume-atualizacao" "$TARGET_DIR/etc/init.d/S00lume-atualizacao" "$TARGET_DIR/usr/bin/lume-logo" "$TARGET_DIR/etc/init.d/S11lume-logo" \
    "$TARGET_DIR/usr/bin/lume-spotify" "$TARGET_DIR/usr/bin/lume-tv" "$TARGET_DIR/etc/init.d/S60lume-tv"
# Versão do Bartop: o Lume compara com a publicada e mostra em Configurações
tr -d '\r' < "$HERE/../VERSAO" > "$TARGET_DIR/etc/lume-versao"
# Dados do Lume, como no PS4 (/data); o app fica em /app0, instalado pelo pacote lume
mkdir -p "$TARGET_DIR/data"
# O dropbear recusa a chave se a pasta do usuário ou o authorized_keys estiverem abertos demais.
mkdir -p "$TARGET_DIR/root/.ssh"
chmod 0700 "$TARGET_DIR/root" "$TARGET_DIR/root/.ssh"
# só a imagem de diagnóstico (LUME_DIAG_SSH=1) tem chave
if [ -e "$TARGET_DIR/root/.ssh/authorized_keys" ]; then chmod 0600 "$TARGET_DIR/root/.ssh/authorized_keys"; fi
chmod 0755 "$TARGET_DIR/etc/init.d/S45lume-ssh"

# Modo TV: o navegador roda com um usuário próprio ("tv"), nunca como root, nos grupos do som, do vídeo e dos
# controles. O perfil dele (sessões dos serviços) fica em /data/lume-tv, que as atualizações não apagam.
if ! grep -q '^tv:' "$TARGET_DIR/etc/passwd"; then
    echo 'tv:x:1001:1001:Modo TV:/data/lume-tv/casa:/bin/sh' >> "$TARGET_DIR/etc/passwd"
    echo 'tv:*:19000:0:99999:7:::' >> "$TARGET_DIR/etc/shadow"
    echo 'tv:x:1001:' >> "$TARGET_DIR/etc/group"
fi
awk -F: -v OFS=: '($1 == "audio" || $1 == "video" || $1 == "input" || $1 == "render") && ("," $4 ",") !~ /,tv,/ { $4 = $4 == "" ? "tv" : $4 ",tv" } { print }' \
    "$TARGET_DIR/etc/group" > "$TARGET_DIR/etc/group.novo" && mv "$TARGET_DIR/etc/group.novo" "$TARGET_DIR/etc/group"
# O avahi (anúncio do AirPlay na rede) só sobe quando o espelhamento do iPhone abre (lume-tv): desligado, não ocupa memória.
for f in "$TARGET_DIR"/etc/init.d/S*avahi-daemon; do [ -e "$f" ] && mv "$f" "$TARGET_DIR/etc/init.d/avahi-daemon.desligado" || true; done
