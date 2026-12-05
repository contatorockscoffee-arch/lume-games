# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mame2003_plus: libretro/mame2003-plus-libretro (MAME (nao comercial))

LUME_CORE_MAME2003_PLUS_VERSION = a4df20aee7e101304ee094c75a6fdf0c19782f65
LUME_CORE_MAME2003_PLUS_SITE = $(call github,libretro,mame2003-plus-libretro,$(LUME_CORE_MAME2003_PLUS_VERSION))
LUME_CORE_MAME2003_PLUS_LICENSE = MAME (nao comercial)

define LUME_CORE_MAME2003_PLUS_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MAME2003_PLUS_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mame2003_plus_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mame2003_plus.prx
endef

$(eval $(generic-package))
