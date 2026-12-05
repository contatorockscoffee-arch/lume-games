# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# prboom: libretro/libretro-prboom (GPL-2.0)

LUME_CORE_PRBOOM_VERSION = ab781e69a8bdb1e8b086df960b09a786f69850f1
LUME_CORE_PRBOOM_SITE = $(call github,libretro,libretro-prboom,$(LUME_CORE_PRBOOM_VERSION))
LUME_CORE_PRBOOM_LICENSE = GPL-2.0

define LUME_CORE_PRBOOM_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_PRBOOM_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./prboom_libretro.so $(TARGET_DIR)/app0/sce_module/lume_prboom.prx
endef

$(eval $(generic-package))
