################################################################################
#
# lume-core-play: PlayStation 2 (Play!, BSD-2-Clause), experimental. Vídeo em OpenGL ES 3 (USE_GLES), como o N64.
# Os submódulos trazem as bibliotecas do próprio projeto. GameConfig.xml: ajustes por jogo, lidos de /usr/local/share.
#
################################################################################

LUME_CORE_PLAY_VERSION = 1f27232772e484bfb79364b751b84f41f4c87481
LUME_CORE_PLAY_SITE = https://github.com/jpd002/Play-.git
LUME_CORE_PLAY_SITE_METHOD = git
LUME_CORE_PLAY_GIT_SUBMODULES = YES
LUME_CORE_PLAY_LICENSE = BSD-2-Clause
LUME_CORE_PLAY_LICENSE_FILES = License.txt
LUME_CORE_PLAY_DEPENDENCIES = libgles zlib openssl libcurl

LUME_CORE_PLAY_CONF_OPTS = -DBUILD_LIBRETRO_CORE=ON -DBUILD_PLAY=OFF -DBUILD_TESTS=OFF -DUSE_GLES=ON -DBUILD_SHARED_LIBS=OFF
LUME_CORE_PLAY_BUILD_OPTS = --target play_libretro

define LUME_CORE_PLAY_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $$(find $(@D) -name play_libretro.so | head -n 1) $(TARGET_DIR)/app0/sce_module/lume_play.prx
	$(INSTALL) -D -m 0644 $(@D)/GameConfig.xml $(TARGET_DIR)/usr/local/share/GameConfig.xml
endef

$(eval $(cmake-package))
