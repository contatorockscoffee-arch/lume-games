################################################################################
#
# lume-core-snes9x2010: SNES (licença não comercial do Snes9x).
# Jogo europeu (PAL) roda a 50 quadros/s: é o normal do console, não falta de força (medido: 1,4 ms por quadro).
#
################################################################################

LUME_CORE_SNES9X2010_VERSION = 82904a95e9bab2c3e63395e4b9ece8fdca8b785d
LUME_CORE_SNES9X2010_SITE = https://github.com/libretro/snes9x2010.git
LUME_CORE_SNES9X2010_SITE_METHOD = git
LUME_CORE_SNES9X2010_LICENSE = Snes9x (nao comercial)
LUME_CORE_SNES9X2010_LICENSE_FILES = LICENSE.txt

define LUME_CORE_SNES9X2010_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D) -f Makefile.libretro platform=unix
endef

define LUME_CORE_SNES9X2010_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/snes9x2010_libretro.so $(TARGET_DIR)/app0/sce_module/lume_snes9x2010.prx
endef

$(eval $(generic-package))
