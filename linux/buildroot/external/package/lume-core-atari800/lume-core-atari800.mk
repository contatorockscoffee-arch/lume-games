# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# atari800: libretro/libretro-atari800 (GPL-2.0)

LUME_CORE_ATARI800_VERSION = 87ed799f7c7f4366f4253169a1cddc7efb9ab80d
LUME_CORE_ATARI800_SITE = $(call github,libretro,libretro-atari800,$(LUME_CORE_ATARI800_VERSION))
LUME_CORE_ATARI800_LICENSE = GPL-2.0

define LUME_CORE_ATARI800_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_ATARI800_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./atari800_libretro.so $(TARGET_DIR)/app0/sce_module/lume_atari800.prx
endef

$(eval $(generic-package))
