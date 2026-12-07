# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# gambatte: libretro/gambatte-libretro (GPL-2.0)

LUME_CORE_GAMBATTE_VERSION = b14881d382d251c75dcf465ccc9e0f1e1bb39ca9
LUME_CORE_GAMBATTE_SITE = $(call github,libretro,gambatte-libretro,$(LUME_CORE_GAMBATTE_VERSION))
LUME_CORE_GAMBATTE_LICENSE = GPL-2.0

define LUME_CORE_GAMBATTE_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile.libretro platform=unix 
endef

define LUME_CORE_GAMBATTE_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./gambatte_libretro.so $(TARGET_DIR)/app0/sce_module/lume_gambatte.prx
endef

$(eval $(generic-package))
