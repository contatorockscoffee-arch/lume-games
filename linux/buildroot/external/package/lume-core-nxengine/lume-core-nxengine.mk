# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# nxengine: libretro/nxengine-libretro (GPL-3.0)

LUME_CORE_NXENGINE_VERSION = fd1c0686f8b4c0aea9b5addbc077e3ad7da23bb7
LUME_CORE_NXENGINE_SITE = $(call github,libretro,nxengine-libretro,$(LUME_CORE_NXENGINE_VERSION))
LUME_CORE_NXENGINE_LICENSE = GPL-3.0

define LUME_CORE_NXENGINE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_NXENGINE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./nxengine_libretro.so $(TARGET_DIR)/app0/sce_module/lume_nxengine.prx
endef

$(eval $(generic-package))
