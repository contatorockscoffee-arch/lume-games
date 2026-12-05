# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# neocd: libretro/neocd_libretro (LGPL-3.0)

LUME_CORE_NEOCD_VERSION = b1e04c738cb48a1dae0574b8877f6a116d270ca1
LUME_CORE_NEOCD_SITE = $(call github,libretro,neocd_libretro,$(LUME_CORE_NEOCD_VERSION))
LUME_CORE_NEOCD_LICENSE = LGPL-3.0

define LUME_CORE_NEOCD_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_NEOCD_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./neocd_libretro.so $(TARGET_DIR)/app0/sce_module/lume_neocd.prx
endef

$(eval $(generic-package))
