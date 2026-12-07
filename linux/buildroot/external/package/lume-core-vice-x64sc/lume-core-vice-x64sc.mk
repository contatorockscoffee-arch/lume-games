# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# vice_x64sc: libretro/vice-libretro (GPL-2.0)

LUME_CORE_VICE_X64SC_VERSION = 9dba3735d988a857a596cabcc0281ad20bcc90e4
LUME_CORE_VICE_X64SC_SITE = $(call github,libretro,vice-libretro,$(LUME_CORE_VICE_X64SC_VERSION))
LUME_CORE_VICE_X64SC_LICENSE = GPL-2.0

define LUME_CORE_VICE_X64SC_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix EMUTYPE=x64sc
endef

define LUME_CORE_VICE_X64SC_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./vice_x64sc_libretro.so $(TARGET_DIR)/app0/sce_module/lume_vice_x64sc.prx
endef

$(eval $(generic-package))
