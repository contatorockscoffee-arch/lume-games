# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# picodrive: libretro/picodrive (PicoDrive (nao comercial))

LUME_CORE_PICODRIVE_VERSION = 1890c2932234c9d30f4cd3851d02228baae8f09e
LUME_CORE_PICODRIVE_SITE = https://github.com/libretro/picodrive.git
LUME_CORE_PICODRIVE_SITE_METHOD = git
LUME_CORE_PICODRIVE_GIT_SUBMODULES = YES
LUME_CORE_PICODRIVE_LICENSE = PicoDrive (nao comercial)

define LUME_CORE_PICODRIVE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile.libretro platform=unix 
endef

define LUME_CORE_PICODRIVE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./picodrive_libretro.so $(TARGET_DIR)/app0/sce_module/lume_picodrive.prx
endef

$(eval $(generic-package))
