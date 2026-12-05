# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mrboom: Javanaise/mrboom-libretro (MIT)

LUME_CORE_MRBOOM_VERSION = 92d4edc59cfb2ee184c34bc7ebbe97eb3dbbefd2
LUME_CORE_MRBOOM_SITE = https://github.com/Javanaise/mrboom-libretro.git
LUME_CORE_MRBOOM_SITE_METHOD = git
LUME_CORE_MRBOOM_GIT_SUBMODULES = YES
LUME_CORE_MRBOOM_LICENSE = MIT

define LUME_CORE_MRBOOM_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MRBOOM_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mrboom_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mrboom.prx
endef

$(eval $(generic-package))
