# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# desmume2015: libretro/desmume2015 (GPL-2.0)

LUME_CORE_DESMUME2015_VERSION = 422b688009ccb9f2917c086a8fe79c8cecb030ae
LUME_CORE_DESMUME2015_SITE = $(call github,libretro,desmume2015,$(LUME_CORE_DESMUME2015_VERSION))
LUME_CORE_DESMUME2015_LICENSE = GPL-2.0

define LUME_CORE_DESMUME2015_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/desmume -f Makefile.libretro platform=unix 
endef

define LUME_CORE_DESMUME2015_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/desmume/desmume2015_libretro.so $(TARGET_DIR)/app0/sce_module/lume_desmume2015.prx
endef

$(eval $(generic-package))
