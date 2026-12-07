# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# lutro: libretro/libretro-lutro (MIT)

LUME_CORE_LUTRO_VERSION = 6224157a615b18507bc0b117a3398c7a324cd3e5
LUME_CORE_LUTRO_SITE = $(call github,libretro,libretro-lutro,$(LUME_CORE_LUTRO_VERSION))
LUME_CORE_LUTRO_LICENSE = MIT

define LUME_CORE_LUTRO_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_LUTRO_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./lutro_libretro.so $(TARGET_DIR)/app0/sce_module/lume_lutro.prx
endef

$(eval $(generic-package))
