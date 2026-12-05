# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# pokemini: libretro/PokeMini (GPL-3.0)

LUME_CORE_POKEMINI_VERSION = 132111b76343559860532a1ccc094f93f1ed5650
LUME_CORE_POKEMINI_SITE = $(call github,libretro,PokeMini,$(LUME_CORE_POKEMINI_VERSION))
LUME_CORE_POKEMINI_LICENSE = GPL-3.0

define LUME_CORE_POKEMINI_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile.libretro platform=unix 
endef

define LUME_CORE_POKEMINI_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./pokemini_libretro.so $(TARGET_DIR)/app0/sce_module/lume_pokemini.prx
endef

$(eval $(generic-package))
