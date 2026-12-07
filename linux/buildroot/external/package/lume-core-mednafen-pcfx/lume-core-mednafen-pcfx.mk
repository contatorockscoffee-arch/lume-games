# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mednafen_pcfx: libretro/beetle-pcfx-libretro (GPL-2.0)

LUME_CORE_MEDNAFEN_PCFX_VERSION = c1650bad5fbdcc3c3ccd45e29e3983e1ccf16cff
LUME_CORE_MEDNAFEN_PCFX_SITE = $(call github,libretro,beetle-pcfx-libretro,$(LUME_CORE_MEDNAFEN_PCFX_VERSION))
LUME_CORE_MEDNAFEN_PCFX_LICENSE = GPL-2.0

define LUME_CORE_MEDNAFEN_PCFX_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MEDNAFEN_PCFX_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mednafen_pcfx_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mednafen_pcfx.prx
endef

$(eval $(generic-package))
