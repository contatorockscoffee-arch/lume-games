################################################################################
#
# lume-core-mupen64plus-next: Nintendo 64 (GPL-2.0). Recompilador x86-64 (nasm) e vídeo GLideN64 em
# OpenGL ES 3 (FORCE_GLES3): o Lume cria o contexto sem janela e lê o quadro de volta.
#
################################################################################

LUME_CORE_MUPEN64PLUS_NEXT_VERSION = 8623e490a8773fcb6c10f424cebbdb0ac44e88ea
LUME_CORE_MUPEN64PLUS_NEXT_SITE = $(call github,libretro,mupen64plus-libretro-nx,$(LUME_CORE_MUPEN64PLUS_NEXT_VERSION))
LUME_CORE_MUPEN64PLUS_NEXT_LICENSE = GPL-2.0
LUME_CORE_MUPEN64PLUS_NEXT_DEPENDENCIES = host-nasm libgles

define LUME_CORE_MUPEN64PLUS_NEXT_BUILD_CMDS
	$(TARGET_MAKE_ENV) $(TARGET_CONFIGURE_OPTS) $(MAKE) -C $(@D) \
		platform=unix ARCH=x86_64 WITH_DYNAREC=x86_64 FORCE_GLES3=1 GIT_VERSION=" 8623e49"
endef

define LUME_CORE_MUPEN64PLUS_NEXT_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(@D)/mupen64plus_next_libretro.so $(TARGET_DIR)/app0/sce_module/lume_mupen64plus_next.prx
endef

$(eval $(generic-package))
