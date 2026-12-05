# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# genesis_plus_gx: libretro/Genesis-Plus-GX (Genesis Plus GX (nao comercial))

LUME_CORE_GENESIS_PLUS_GX_VERSION = 51348f65738b0c75f4b8b4488fbc67645e3769af
LUME_CORE_GENESIS_PLUS_GX_SITE = $(call github,libretro,Genesis-Plus-GX,$(LUME_CORE_GENESIS_PLUS_GX_VERSION))
LUME_CORE_GENESIS_PLUS_GX_LICENSE = Genesis Plus GX (nao comercial)

define LUME_CORE_GENESIS_PLUS_GX_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile.libretro platform=unix 
endef

define LUME_CORE_GENESIS_PLUS_GX_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./genesis_plus_gx_libretro.so $(TARGET_DIR)/app0/sce_module/lume_genesis_plus_gx.prx
endef

$(eval $(generic-package))
