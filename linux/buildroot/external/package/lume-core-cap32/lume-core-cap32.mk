# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# cap32: libretro/libretro-cap32 (GPL-2.0)

LUME_CORE_CAP32_VERSION = 06ad0da5d003ab8f2359300ebce4cf31d4c55b6e
LUME_CORE_CAP32_SITE = $(call github,libretro,libretro-cap32,$(LUME_CORE_CAP32_VERSION))
LUME_CORE_CAP32_LICENSE = GPL-2.0

define LUME_CORE_CAP32_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_CAP32_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./cap32_libretro.so $(TARGET_DIR)/app0/sce_module/lume_cap32.prx
endef

$(eval $(generic-package))
