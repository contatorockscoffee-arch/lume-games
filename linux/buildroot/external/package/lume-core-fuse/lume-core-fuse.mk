# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# fuse: libretro/fuse-libretro (GPL-3.0)

LUME_CORE_FUSE_VERSION = 17dc5532aa29448a764a922a1b99f57d5e308dde
LUME_CORE_FUSE_SITE = $(call github,libretro,fuse-libretro,$(LUME_CORE_FUSE_VERSION))
LUME_CORE_FUSE_LICENSE = GPL-3.0

define LUME_CORE_FUSE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_FUSE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./fuse_libretro.so $(TARGET_DIR)/app0/sce_module/lume_fuse.prx
endef

$(eval $(generic-package))
