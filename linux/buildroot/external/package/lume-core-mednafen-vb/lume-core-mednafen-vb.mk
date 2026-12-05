# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mednafen_vb: libretro/beetle-vb-libretro (GPL-2.0)

LUME_CORE_MEDNAFEN_VB_VERSION = 3d8052cfee21bf3987545edc684c37f150155d4f
LUME_CORE_MEDNAFEN_VB_SITE = $(call github,libretro,beetle-vb-libretro,$(LUME_CORE_MEDNAFEN_VB_VERSION))
LUME_CORE_MEDNAFEN_VB_LICENSE = GPL-2.0

define LUME_CORE_MEDNAFEN_VB_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MEDNAFEN_VB_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mednafen_vb_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mednafen_vb.prx
endef

$(eval $(generic-package))
