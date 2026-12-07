# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# freeintv: libretro/FreeIntv (GPL-3.0)

LUME_CORE_FREEINTV_VERSION = 23fdc03330c31dc7c866ef216a74baf25e4095e5
LUME_CORE_FREEINTV_SITE = $(call github,libretro,FreeIntv,$(LUME_CORE_FREEINTV_VERSION))
LUME_CORE_FREEINTV_LICENSE = GPL-3.0

define LUME_CORE_FREEINTV_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_FREEINTV_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./freeintv_libretro.so $(TARGET_DIR)/app0/sce_module/lume_freeintv.prx
endef

$(eval $(generic-package))
