# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# vecx: libretro/libretro-vecx (GPL-3.0)

LUME_CORE_VECX_VERSION = dccff5402a16d1ea7c112095a8e42632bf149506
LUME_CORE_VECX_SITE = $(call github,libretro,libretro-vecx,$(LUME_CORE_VECX_VERSION))
LUME_CORE_VECX_LICENSE = GPL-3.0

define LUME_CORE_VECX_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix HAS_GPU=0
endef

define LUME_CORE_VECX_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./vecx_libretro.so $(TARGET_DIR)/app0/sce_module/lume_vecx.prx
endef

$(eval $(generic-package))
