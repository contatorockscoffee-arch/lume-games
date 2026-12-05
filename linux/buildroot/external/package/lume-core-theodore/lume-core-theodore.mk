# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# theodore: Zlika/theodore (GPL-3.0)

LUME_CORE_THEODORE_VERSION = 4d469ce0f71ee046ceb78cdbf8e9f18364aaa918
LUME_CORE_THEODORE_SITE = https://github.com/Zlika/theodore.git
LUME_CORE_THEODORE_SITE_METHOD = git
LUME_CORE_THEODORE_GIT_SUBMODULES = YES
LUME_CORE_THEODORE_LICENSE = GPL-3.0

define LUME_CORE_THEODORE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_THEODORE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./theodore_libretro.so $(TARGET_DIR)/app0/sce_module/lume_theodore.prx
endef

$(eval $(generic-package))
