# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# handy: libretro/libretro-handy (Zlib)

LUME_CORE_HANDY_VERSION = bc55d462f0b2d6b073ea93dc552ebd73cec60fd1
LUME_CORE_HANDY_SITE = $(call github,libretro,libretro-handy,$(LUME_CORE_HANDY_VERSION))
LUME_CORE_HANDY_LICENSE = Zlib

define LUME_CORE_HANDY_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_HANDY_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./handy_libretro.so $(TARGET_DIR)/app0/sce_module/lume_handy.prx
endef

$(eval $(generic-package))
