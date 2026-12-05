# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# virtualjaguar: libretro/virtualjaguar-libretro (GPL-3.0)

LUME_CORE_VIRTUALJAGUAR_VERSION = 4e27ea44da58978d7f02a68a4d6bf36553cc25a2
LUME_CORE_VIRTUALJAGUAR_SITE = $(call github,libretro,virtualjaguar-libretro,$(LUME_CORE_VIRTUALJAGUAR_VERSION))
LUME_CORE_VIRTUALJAGUAR_LICENSE = GPL-3.0

define LUME_CORE_VIRTUALJAGUAR_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_VIRTUALJAGUAR_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./virtualjaguar_libretro.so $(TARGET_DIR)/app0/sce_module/lume_virtualjaguar.prx
endef

$(eval $(generic-package))
