# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# eightyone: libretro/81-libretro (GPL-3.0)

LUME_CORE_EIGHTYONE_VERSION = fa7094910d040baa5fd8b11dbf6a1a618330ecd9
LUME_CORE_EIGHTYONE_SITE = $(call github,libretro,81-libretro,$(LUME_CORE_EIGHTYONE_VERSION))
LUME_CORE_EIGHTYONE_LICENSE = GPL-3.0

define LUME_CORE_EIGHTYONE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_EIGHTYONE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./81_libretro.so $(TARGET_DIR)/app0/sce_module/lume_eightyone.prx
endef

$(eval $(generic-package))
