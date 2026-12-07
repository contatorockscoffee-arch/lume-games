# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# fbneo: libretro/FBNeo (FBNeo (nao comercial))

LUME_CORE_FBNEO_VERSION = ed65bcf52e99540969ad08bf75fad62d47065f87
LUME_CORE_FBNEO_SITE = $(call github,libretro,FBNeo,$(LUME_CORE_FBNEO_VERSION))
LUME_CORE_FBNEO_LICENSE = FBNeo (nao comercial)

define LUME_CORE_FBNEO_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/src/burner/libretro -f Makefile platform=unix 
endef

define LUME_CORE_FBNEO_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/src/burner/libretro/fbneo_libretro.so $(TARGET_DIR)/app0/sce_module/lume_fbneo.prx
endef

$(eval $(generic-package))
