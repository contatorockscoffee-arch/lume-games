# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mednafen_supergrafx: libretro/beetle-supergrafx-libretro (GPL-2.0)

LUME_CORE_MEDNAFEN_SUPERGRAFX_VERSION = 9c11dcd213a79d57d2c86313971631af801f2cdc
LUME_CORE_MEDNAFEN_SUPERGRAFX_SITE = $(call github,libretro,beetle-supergrafx-libretro,$(LUME_CORE_MEDNAFEN_SUPERGRAFX_VERSION))
LUME_CORE_MEDNAFEN_SUPERGRAFX_LICENSE = GPL-2.0

define LUME_CORE_MEDNAFEN_SUPERGRAFX_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MEDNAFEN_SUPERGRAFX_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mednafen_supergrafx_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mednafen_supergrafx.prx
endef

$(eval $(generic-package))
