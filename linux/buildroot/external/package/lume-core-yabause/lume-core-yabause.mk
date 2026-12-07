# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# yabause: libretro/yabause (GPL-2.0)

LUME_CORE_YABAUSE_VERSION = 8926b0c6c347f8c5c755911ddb0ac695420ffbf8
LUME_CORE_YABAUSE_SITE = $(call github,libretro,yabause,$(LUME_CORE_YABAUSE_VERSION))
LUME_CORE_YABAUSE_LICENSE = GPL-2.0

define LUME_CORE_YABAUSE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/yabause/src/libretro -f Makefile platform=unix 
endef

define LUME_CORE_YABAUSE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/yabause/src/libretro/yabause_libretro.so $(TARGET_DIR)/app0/sce_module/lume_yabause.prx
endef

$(eval $(generic-package))
