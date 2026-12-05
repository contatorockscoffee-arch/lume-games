# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# fceumm: libretro/libretro-fceumm (GPL-2.0)

LUME_CORE_FCEUMM_VERSION = fb919fb6fa881aaa6279b765d480220579e5c606
LUME_CORE_FCEUMM_SITE = $(call github,libretro,libretro-fceumm,$(LUME_CORE_FCEUMM_VERSION))
LUME_CORE_FCEUMM_LICENSE = GPL-2.0

define LUME_CORE_FCEUMM_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile.libretro platform=unix 
endef

define LUME_CORE_FCEUMM_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./fceumm_libretro.so $(TARGET_DIR)/app0/sce_module/lume_fceumm.prx
endef

$(eval $(generic-package))
