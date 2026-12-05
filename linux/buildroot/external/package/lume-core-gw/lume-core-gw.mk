# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# gw: libretro/gw-libretro (Zlib)

LUME_CORE_GW_VERSION = 91d599b951e7bfe7e040347f58667cba20074adc
LUME_CORE_GW_SITE = $(call github,libretro,gw-libretro,$(LUME_CORE_GW_VERSION))
LUME_CORE_GW_LICENSE = Zlib

define LUME_CORE_GW_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_GW_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./gw_libretro.so $(TARGET_DIR)/app0/sce_module/lume_gw.prx
endef

$(eval $(generic-package))
