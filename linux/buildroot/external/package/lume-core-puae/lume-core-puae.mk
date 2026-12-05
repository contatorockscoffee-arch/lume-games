# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# puae: libretro/libretro-uae (GPL-2.0)

LUME_CORE_PUAE_VERSION = f239f06419b39829881cd3b4d4511ea4a54df4a3
LUME_CORE_PUAE_SITE = $(call github,libretro,libretro-uae,$(LUME_CORE_PUAE_VERSION))
LUME_CORE_PUAE_LICENSE = GPL-2.0

define LUME_CORE_PUAE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_PUAE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./puae_libretro.so $(TARGET_DIR)/app0/sce_module/lume_puae.prx
endef

$(eval $(generic-package))
