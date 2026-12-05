# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# dosbox_pure: libretro/dosbox-pure (GPL-2.0)

LUME_CORE_DOSBOX_PURE_VERSION = e39497e7c2a32c67c26e6598dd14f6d58c384bfd
LUME_CORE_DOSBOX_PURE_SITE = $(call github,libretro,dosbox-pure,$(LUME_CORE_DOSBOX_PURE_VERSION))
LUME_CORE_DOSBOX_PURE_LICENSE = GPL-2.0

define LUME_CORE_DOSBOX_PURE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_DOSBOX_PURE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./dosbox_pure_libretro.so $(TARGET_DIR)/app0/sce_module/lume_dosbox_pure.prx
endef

$(eval $(generic-package))
