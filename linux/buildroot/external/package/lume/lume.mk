################################################################################
#
# lume: o app do PS4 (ps4/SDL2) compilado para Linux por linux/app/Makefile.
# A fonte é o próprio repositório (local); instala em /app0 como no PS4.
#
################################################################################

LUME_VERSION = local
LUME_SITE = $(BR2_EXTERNAL_LUME_PATH)/../../..
LUME_SITE_METHOD = local
LUME_LICENSE = Proprietario
LUME_DEPENDENCIES = sdl2 libcurl alsa-lib bearssl stb jpeg ffmpeg   # ffmpeg: TV ao vivo (lume_iptv.cpp)

# Só copia o que a compilação usa (o repositório tem também o desktop, a nuvem e os catálogos)
LUME_OVERRIDE_SRCDIR_RSYNC_EXCLUSIONS = --exclude=desktop --exclude=cloud --exclude=catalogs --exclude=build-output --exclude=node_modules

define LUME_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(MAKE) -C $(@D)/linux/app \
		CC="$(TARGET_CC)" CXX="$(TARGET_CXX)" PKG_CONFIG="$(PKG_CONFIG_HOST_BINARY)" \
		ARCH="-march=x86-64-v2 -mtune=ivybridge"
endef

define LUME_INSTALL_TARGET_CMDS
	rm -rf $(TARGET_DIR)/app0/assets
	$(TARGET_MAKE_ENV) $(MAKE) -C $(@D)/linux/app app0 DEST=$(TARGET_DIR)/app0
endef

$(eval $(generic-package))
