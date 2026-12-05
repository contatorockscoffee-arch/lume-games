# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# prosystem: libretro/prosystem-libretro (GPL-2.0)

LUME_CORE_PROSYSTEM_VERSION = 8a88014287c7a01cd568067e5a557d0a2b2a051f
LUME_CORE_PROSYSTEM_SITE = $(call github,libretro,prosystem-libretro,$(LUME_CORE_PROSYSTEM_VERSION))
LUME_CORE_PROSYSTEM_LICENSE = GPL-2.0

define LUME_CORE_PROSYSTEM_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_PROSYSTEM_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./prosystem_libretro.so $(TARGET_DIR)/app0/sce_module/lume_prosystem.prx
endef

$(eval $(generic-package))
