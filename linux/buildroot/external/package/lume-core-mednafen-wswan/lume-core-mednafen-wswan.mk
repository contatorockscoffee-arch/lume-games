# GERADO por linux/cores/gerar-pacotes.sh a partir de linux/cores/cores.tsv: não edite.
# mednafen_wswan: libretro/beetle-wswan-libretro (GPL-2.0)

LUME_CORE_MEDNAFEN_WSWAN_VERSION = 4b01295838ea89e3f1355bbe4cb5cf98aa6108cd
LUME_CORE_MEDNAFEN_WSWAN_SITE = $(call github,libretro,beetle-wswan-libretro,$(LUME_CORE_MEDNAFEN_WSWAN_VERSION))
LUME_CORE_MEDNAFEN_WSWAN_LICENSE = GPL-2.0

define LUME_CORE_MEDNAFEN_WSWAN_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D)/. -f Makefile platform=unix 
endef

define LUME_CORE_MEDNAFEN_WSWAN_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/./mednafen_wswan_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mednafen_wswan.prx
endef

$(eval $(generic-package))
