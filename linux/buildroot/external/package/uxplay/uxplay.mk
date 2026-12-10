################################################################################
#
# uxplay: servidor AirPlay (espelhamento do iPhone), com GStreamer
#
################################################################################

UXPLAY_VERSION = 1.73.7
UXPLAY_SITE = $(call github,FDH2,UxPlay,v$(UXPLAY_VERSION))
UXPLAY_LICENSE = GPL-3.0+
UXPLAY_LICENSE_FILES = LICENSE
UXPLAY_DEPENDENCIES = host-pkgconf avahi dbus gstreamer1 gst1-plugins-base libplist openssl

# NO_MARCH_NATIVE: sem isto o CMake compila com -march=native, do computador da montagem (com AVX)
# NO_X11_DEPS: o aparelho nao tem servidor X; a tela e o kmssink do GStreamer
UXPLAY_CONF_OPTS = -DNO_MARCH_NATIVE=ON -DNO_X11_DEPS=ON -DCMAKE_BUILD_TYPE=Release

# So o programa (o cmake --install padrao leva tambem manual, scripts de Bluetooth e documentos)
define UXPLAY_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $(UXPLAY_BUILDDIR)/uxplay $(TARGET_DIR)/usr/bin/uxplay
endef

$(eval $(cmake-package))
