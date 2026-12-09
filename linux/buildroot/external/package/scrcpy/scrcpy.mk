################################################################################
#
# scrcpy: espelha o Android. Versao 3.3.4: a ultima que usa SDL2 (a 4.0 em diante pede SDL3,
# que o Buildroot 2025.02 nao tem).
#
################################################################################

SCRCPY_VERSION = 3.3.4
SCRCPY_SITE = $(call github,Genymobile,scrcpy,v$(SCRCPY_VERSION))
SCRCPY_LICENSE = Apache-2.0
SCRCPY_LICENSE_FILES = LICENSE
SCRCPY_DEPENDENCIES = host-pkgconf ffmpeg libusb sdl2

# O servidor (.jar) oficial da mesma versao, baixado como arquivo extra (com sha256 no .hash)
SCRCPY_SERVER = scrcpy-server-v$(SCRCPY_VERSION)
SCRCPY_EXTRA_DOWNLOADS = https://github.com/Genymobile/scrcpy/releases/download/v$(SCRCPY_VERSION)/$(SCRCPY_SERVER)

# v4l2 (libavdevice) e para gravar numa camera virtual: nao precisa
SCRCPY_CONF_OPTS = \
	-Dcompile_server=false \
	-Dprebuilt_server=$(SCRCPY_DL_DIR)/$(SCRCPY_SERVER) \
	-Dv4l2=false \
	-Dusb=true

# Com compile_server=false o meson nao instala o servidor: copia aqui, no lugar que o scrcpy procura
define SCRCPY_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/build/app/scrcpy $(TARGET_DIR)/usr/bin/scrcpy
	$(INSTALL) -D -m 0644 $(SCRCPY_DL_DIR)/$(SCRCPY_SERVER) $(TARGET_DIR)/usr/share/scrcpy/scrcpy-server
	$(INSTALL) -D -m 0644 $(@D)/app/data/scrcpy.png $(TARGET_DIR)/usr/share/icons/hicolor/256x256/apps/scrcpy.png
	$(INSTALL) -D -m 0644 $(@D)/app/data/disconnected.png $(TARGET_DIR)/usr/share/icons/hicolor/256x256/apps/disconnected.png
endef

$(eval $(meson-package))
