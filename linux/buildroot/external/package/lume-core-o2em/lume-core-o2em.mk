# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# o2em: libretro/libretro-o2em (Artistic-1.0)

LUME_CORE_O2EM_VERSION = 679d6fec04963f6e70a7ec217e3d0ebb1fe472fc
LUME_CORE_O2EM_SITE = $(call github,libretro,libretro-o2em,$(LUME_CORE_O2EM_VERSION))
LUME_CORE_O2EM_LICENSE = Artistic-1.0

define LUME_CORE_O2EM_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_O2EM_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./o2em_libretro.so $(TARGET_DIR)/app0/sce_module/lume_o2em.prx
endef

$(eval $(generic-package))
