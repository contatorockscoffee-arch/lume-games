# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mednafen_ngp: libretro/beetle-ngp-libretro (GPL-2.0)

LUME_CORE_MEDNAFEN_NGP_VERSION = a50d5ac288a81f2104ddf43195a4efdd15c72227
LUME_CORE_MEDNAFEN_NGP_SITE = $(call github,libretro,beetle-ngp-libretro,$(LUME_CORE_MEDNAFEN_NGP_VERSION))
LUME_CORE_MEDNAFEN_NGP_LICENSE = GPL-2.0

define LUME_CORE_MEDNAFEN_NGP_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MEDNAFEN_NGP_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mednafen_ngp_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mednafen_ngp.prx
endef

$(eval $(generic-package))
