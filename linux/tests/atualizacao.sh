#!/bin/sh
# Atualização do Bartop de ponta a ponta numa raiz de mentira: preparar, trocar no boot, confirmar, voltar e queda de luz.
# Uso: atualizacao.sh (Linux, com cc e xz). Dados inventados.
set -u
REPO=$(cd "$(dirname "$0")/../.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
F=0; ok() { echo "ok: $1"; }; falha() { echo "FALHOU: $1"; F=1; }
tr -d '\r' < "$REPO/linux/buildroot/overlay/usr/bin/lume-atualizacao" > "$T/atu"
cc -Wall -Werror -O1 -o "$T/trocar" "$REPO/linux/tools/lume-trocar.c" || { falha "lume-trocar não compilou"; exit 1; }
export LUME_TROCAR="$T/trocar" LUME_REINICIAR=
sistema() {   # PASTA VERSAO
    mkdir -p "$1/app0" "$1/sbin" "$1/bin" "$1/boot/grub" "$1/etc/init.d" "$1/usr/bin" "$1/var/lib/novidade" "$1/var/lib/connman" "$1/root" "$1/data"
    for f in app0/lume app0/lume-trocar sbin/init boot/bzImage boot/grub/grub.cfg etc/init.d/S00lume-atualizacao usr/bin/lume-atualizacao etc/lume-versao; do echo "$2" > "$1/$f"; done
    echo p2 > "$1/etc/lume-audio"; echo dhcp > "$1/var/lib/connman/settings"; echo vazio > "$1/data/settings.txt"; ln -s bin "$1/atalho"
}
comeca() {
    rm -rf "$T/r" "$T/n"; sistema "$T/r" 1.0.0; sistema "$T/n" 1.0.1; echo so-na-nova > "$T/n/extra"
    echo hdmi > "$T/r/etc/lume-audio"; echo ip-fixo > "$T/r/var/lib/connman/settings"; echo som=1 > "$T/r/data/settings.txt"
    (cd "$T/n" && tar -cf - .) | xz -0 > "$T/novo.tar.xz"
    export LUME_RAIZ="$T/r"; D="$T/r/data/atualizacao"
}
atu() { sh "$T/atu" "$@" >> "$T/log" 2>&1; }
v() { for f in app0/lume sbin/init boot/bzImage usr/bin/lume-atualizacao etc/lume-versao; do cat "$T/r/$f"; done | sort -u | tr '\n' ' '; }
minhas() { [ "$(cat "$T/r/etc/lume-audio")" = hdmi ] && [ "$(cat "$T/r/var/lib/connman/settings")" = ip-fixo ] && [ "$(cat "$T/r/data/settings.txt")" = som=1 ]; }

comeca; atu preparar "$T/novo.tar.xz" 1.0.1
[ "$(v)" = "1.0.0 " ] && [ "$(cat "$D/pronto")" = 1.0.1 ] && ok "preparar não mexe no sistema em uso" || falha "preparar: $(v)"
atu ligar
[ "$(v)" = "1.0.1 " ] && [ -e "$T/r/extra" ] && [ -d "$T/r/var/lib/novidade" ] && [ "$(cat "$D/conferir")" = 1.0.1 ] && [ ! -e "$D/novo.plano" ] && ok "ao ligar, o sistema inteiro é o novo" || falha "troca: $(v)"
minhas && ok "som, rede e configurações da pessoa ficaram" || falha "a troca perdeu algo da pessoa"
touch "$D/lume-bartop-1.0.1.tar.xz"; atu ligar; atu confirmar; atu ligar; atu fechou
[ "$(v)" = "1.0.1 " ] && [ -z "$(ls "$D")" ] && ok "confirmada: o anterior e o arquivo baixado saem do disco" || falha "confirmar: $(v) $(ls "$D")"

comeca; atu preparar "$T/novo.tar.xz" 1.0.1; atu ligar; atu ligar; atu fechou; atu ligar
[ "$(v)" = "1.0.1 " ] || falha "voltou cedo demais"
atu fechou; [ "$(v)" = "1.0.1 " ] || falha "trocou o sistema com ele em uso"
atu ligar
[ "$(v)" = "1.0.0 " ] && [ "$(cat "$D/voltou")" = 1.0.1 ] && [ ! -e "$D/conferir" ] && minhas && ok "versão que não abre: volta sozinho para a anterior" || falha "volta: $(v)"
atu ligar; [ "$(v)" = "1.0.0 " ] && ok "depois de voltar, fica na anterior" || falha "trocou de novo depois de voltar"

# luz caiu no meio: parte dos itens já é nova e o plano está no disco
comeca; atu preparar "$T/novo.tar.xz" 1.0.1; mv "$D/pronto" "$D/trocando"; cp "$T/r/etc/lume-audio" "$D/novo/etc/lume-audio"
for f in app0 atalho bin boot etc extra sbin usr; do echo "$(stat -c %i "$D/novo/$f") $f"; done > "$D/novo.plano"
for f in app0 etc; do mv "$T/r/$f" "$T/x"; mv "$D/novo/$f" "$T/r/$f"; mv "$T/x" "$D/novo/$f"; done
atu ligar; [ "$(v)" = "1.0.1 " ] && [ "$(cat "$D/conferir")" = 1.0.1 ] && minhas && ok "luz caiu durante a troca: termina ao ligar" || falha "queda de luz: $(v)"

comeca; atu preparar "$T/novo.tar.xz" 1.0.2 && falha "aceitou versão trocada"; [ ! -e "$D/pronto" ] && ok "arquivo de outra versão é recusado" || falha "versão trocada ficou pronta"
head -c 200 "$T/novo.tar.xz" > "$T/ruim.tar.xz"; atu preparar "$T/ruim.tar.xz" 1.0.1 && falha "aceitou arquivo cortado"
atu ligar; [ "$(v)" = "1.0.0 " ] && ok "arquivo cortado não muda nada" || falha "arquivo cortado: $(v)"
atu preparar "$T/novo.tar.xz" 1.0.1; LUME_TROCAR=false atu ligar; atu ligar
[ "$(v)" = "1.0.0 " ] && [ ! -e "$D/trocando" ] && ok "troca que falha deixa o sistema como estava" || falha "troca com erro: $(v)"
[ "$F" = 0 ] || { echo "--- log"; cat "$T/log"; }
exit "$F"
