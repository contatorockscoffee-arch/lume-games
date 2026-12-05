################################################################################
#
# lume-core-pcsx-rearmed: PS1 (GPL-2.0). Recompilador lightrec (x86-64), como no PS4.
#
################################################################################

LUME_CORE_PCSX_REARMED_VERSION = 921faa093e588c892d702b96419af2196f3d08dc
LUME_CORE_PCSX_REARMED_SITE = https://github.com/libretro/pcsx_rearmed.git
LUME_CORE_PCSX_REARMED_SITE_METHOD = git
LUME_CORE_PCSX_REARMED_GIT_SUBMODULES = YES
LUME_CORE_PCSX_REARMED_LICENSE = GPL-2.0
LUME_CORE_PCSX_REARMED_LICENSE_FILES = COPYING

define LUME_CORE_PCSX_REARMED_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D) -f Makefile.libretro \
		platform=unix ARCH=x86_64 DYNAREC=lightrec
endef

define LUME_CORE_PCSX_REARMED_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/pcsx_rearmed_libretro.so $(TARGET_DIR)/app0/sce_module/lume_pcsx_rearmed.prx
endef

$(eval $(generic-package))
