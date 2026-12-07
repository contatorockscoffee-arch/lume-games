# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# gearcoleco: drhelius/Gearcoleco (GPL-3.0)

LUME_CORE_GEARCOLECO_VERSION = c28eef512062b8fabecd016eab44764e9cc60b1e
LUME_CORE_GEARCOLECO_SITE = $(call github,drhelius,Gearcoleco,$(LUME_CORE_GEARCOLECO_VERSION))
LUME_CORE_GEARCOLECO_LICENSE = GPL-3.0

define LUME_CORE_GEARCOLECO_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/platforms/libretro -f Makefile platform=unix 
endef

define LUME_CORE_GEARCOLECO_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/platforms/libretro/gearcoleco_libretro.so $(TARGET_DIR)/app0/sce_module/lume_gearcoleco.prx
endef

$(eval $(generic-package))
