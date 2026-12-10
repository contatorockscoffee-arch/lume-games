################################################################################
#
# spotifyd: receptor de Spotify Connect (Rust). Backend ALSA e MPRIS por D-Bus,
# sem pulseaudio/portaudio. Instala so o binario e a regra do D-Bus.
#
################################################################################

SPOTIFYD_VERSION = 0.4.2
SPOTIFYD_SITE = $(call github,Spotifyd,spotifyd,v$(SPOTIFYD_VERSION))
SPOTIFYD_LICENSE = GPL-3.0-only
SPOTIFYD_LICENSE_FILES = LICENSE
SPOTIFYD_DEPENDENCIES = host-pkgconf host-cmake alsa-lib dbus openssl

# O spotifyd 0.4.2 pede Rust 1.88 ou mais novo (edicao 2024) e o Buildroot 2025.02 traz o 1.82.
# Troca a versao do rust-bin (compilador pre-compilado, sem compilar o rustc). Esta parte roda depois
# do rust-bin.mk do Buildroot (o external.mk entra depois dos pacotes), por isso refaz as duas variaveis
# que o Buildroot usa para baixar (_DL_VERSION) e aponta o arquivo de somas para o nosso. NAO mexer em
# HOST_RUST_BIN_VERSION: o Buildroot ja montou com ele os nomes das pastas e dos carimbos (fica host-rust-bin-1.82.0
# no disco, mas com o 1.90.0 dentro).
RUST_BIN_VERSION = 1.90.0
HOST_RUST_BIN_DL_VERSION = 1.90.0
HOST_RUST_BIN_HASH_FILES = $(BR2_EXTERNAL_LUME_PATH)/package/spotifyd/rust-bin.hash

# Sem pulseaudio/portaudio: so ALSA e MPRIS. Processador do Bartop: x86-64-v2, sem AVX.
SPOTIFYD_CARGO_BUILD_OPTS = --no-default-features --features "alsa_backend dbus_mpris"
SPOTIFYD_CARGO_ENV = \
	PKG_CONFIG_ALLOW_CROSS=1 \
	CARGO_TARGET_$(call UPPERCASE,$(RUSTC_TARGET_NAME))_RUSTFLAGS="-C target-cpu=x86-64-v2"

# O "cargo build" do Buildroot ja compilou; o "cargo install" padrao compilaria tudo de novo.
define SPOTIFYD_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/target/$(RUSTC_TARGET_NAME)/release/spotifyd $(TARGET_DIR)/usr/bin/spotifyd
	$(INSTALL) -D -m 0644 $(SPOTIFYD_PKGDIR)/spotifyd.conf $(TARGET_DIR)/etc/dbus-1/system.d/spotifyd.conf
endef

$(eval $(cargo-package))
