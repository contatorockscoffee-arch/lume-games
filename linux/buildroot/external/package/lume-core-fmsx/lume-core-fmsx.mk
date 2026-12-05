# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# fmsx: libretro/fmsx-libretro (fMSX (nao comercial))

LUME_CORE_FMSX_VERSION = 4de11755ce4f196ac1c8a7bb20bb4eccbc87a7d4
LUME_CORE_FMSX_SITE = $(call github,libretro,fmsx-libretro,$(LUME_CORE_FMSX_VERSION))
LUME_CORE_FMSX_LICENSE = fMSX (nao comercial)

define LUME_CORE_FMSX_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_FMSX_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./fmsx_libretro.so $(TARGET_DIR)/app0/sce_module/lume_fmsx.prx
endef

$(eval $(generic-package))
