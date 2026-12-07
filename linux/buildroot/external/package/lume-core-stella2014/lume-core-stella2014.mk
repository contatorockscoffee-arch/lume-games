# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# stella2014: libretro/stella2014-libretro (GPL-2.0)

LUME_CORE_STELLA2014_VERSION = 7d1361e407e63f29e52892655069e5fb4096e691
LUME_CORE_STELLA2014_SITE = $(call github,libretro,stella2014-libretro,$(LUME_CORE_STELLA2014_VERSION))
LUME_CORE_STELLA2014_LICENSE = GPL-2.0

define LUME_CORE_STELLA2014_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_STELLA2014_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./stella2014_libretro.so $(TARGET_DIR)/app0/sce_module/lume_stella2014.prx
endef

$(eval $(generic-package))
