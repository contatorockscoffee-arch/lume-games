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
    "$TARGET_DIR/usr/bin/lume-botao" "$TARGET_DIR/usr/bin/lume-atualizacao" "$TARGET_DIR/etc/init.d/S00lume-atualizacao" "$TARGET_DIR/usr/bin/lume-logo" "$TARGET_DIR/etc/init.d/S11lume-logo"
# Versão do Bartop: o Lume compara com a publicada e mostra em Configurações
tr -d '\r' < "$HERE/../VERSAO" > "$TARGET_DIR/etc/lume-versao"
# Dados do Lume, como no PS4 (/data); o app fica em /app0, instalado pelo pacote lume
mkdir -p "$TARGET_DIR/data"
# O dropbear recusa a chave se a pasta do usuário ou o authorized_keys estiverem abertos demais.
chmod 0700 "$TARGET_DIR/root" "$TARGET_DIR/root/.ssh"
chmod 0600 "$TARGET_DIR/root/.ssh/authorized_keys"
