# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# tyrquake: libretro/tyrquake (GPL-2.0)

LUME_CORE_TYRQUAKE_VERSION = 956701d7ddddeb57f3ace660482c053c78c07418
LUME_CORE_TYRQUAKE_SITE = $(call github,libretro,tyrquake,$(LUME_CORE_TYRQUAKE_VERSION))
LUME_CORE_TYRQUAKE_LICENSE = GPL-2.0

define LUME_CORE_TYRQUAKE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_TYRQUAKE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./tyrquake_libretro.so $(TARGET_DIR)/app0/sce_module/lume_tyrquake.prx
endef

$(eval $(generic-package))
