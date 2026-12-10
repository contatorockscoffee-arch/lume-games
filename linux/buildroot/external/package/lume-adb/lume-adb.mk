################################################################################
#
# lume-adb: so o adb moderno (nmeum/android-tools, CMake). O android-tools do
# Buildroot 2025.02 e o adb de 2013: sem "adb pair", sem "adb reverse".
#
################################################################################

LUME_ADB_VERSION = 37.0.1
LUME_ADB_SOURCE = android-tools-$(LUME_ADB_VERSION).tar.xz
LUME_ADB_SITE = https://github.com/nmeum/android-tools/releases/download/$(LUME_ADB_VERSION)
LUME_ADB_LICENSE = Apache-2.0
LUME_ADB_DEPENDENCIES = host-pkgconf host-protobuf protobuf libabseil-cpp fmt brotli lz4 pcre2 zstd zlib

# Sem mDNS (o adb com mDNS pede Rust + corrosion): "adb pair IP:PORTA" e "adb connect IP:PORTA" funcionam sem ele.
# O tarball ja traz as dependencias embutidas (boringssl) com os remendos aplicados.
# libusb embutido: o do Buildroot (1.0.27) nao tem as funcoes SuperSpeed+ que o adb 37 usa. O gtest_prod.h vem junto do boringssl.
# BUILD_SHARED_LIBS=OFF: o Buildroot liga bibliotecas compartilhadas e o boringssl embutido saia como libcrypto.so/libssl.so
# que nao vao para o sistema; no aparelho o adb carregava a libcrypto do OpenSSL e parava em BN_bn2le_padded (1.2.4).
# Desligado, o boringssl e as bibliotecas proprias do adb entram dentro do programa.
LUME_ADB_CONF_OPTS = \
	-DCMAKE_BUILD_TYPE=Release \
	-DBUILD_SHARED_LIBS=OFF \
	-DANDROID_TOOLS_PATCH_VENDOR=OFF \
	-DANDROID_TOOLS_USE_BUNDLED_FMT=OFF \
	-DANDROID_TOOLS_USE_BUNDLED_LIBUSB=ON \
	-DANDROID_TOOLS_ADB_ENABLE_MDNS=OFF \
	-DProtobuf_PROTOC_EXECUTABLE=$(HOST_DIR)/bin/protoc \
	-DCMAKE_CXX_FLAGS="$(TARGET_CXXFLAGS) -I$(LUME_ADB_SRCDIR)/vendor/boringssl/third_party/googletest/googletest/include"

# So o adb (o projeto tambem compila fastboot, mke2fs, f2fs... que o Lume nao usa)
# O CMake do Buildroot compila dentro da pasta do fonte por padrao e o vendor/mkbootimg bate com um nome gerado
LUME_ADB_SUPPORTS_IN_SOURCE_BUILD = NO

# O lz4.pc do Buildroot aponta para /usr/local/include (nao existe no sysroot) e o CMake recusa. So cria a pasta vazia.
define LUME_ADB_MKDIR_LOCAL_INCLUDE
	mkdir -p $(STAGING_DIR)/usr/local/include
endef
LUME_ADB_PRE_CONFIGURE_HOOKS += LUME_ADB_MKDIR_LOCAL_INCLUDE
LUME_ADB_BUILD_OPTS = --target adb

define LUME_ADB_INSTALL_TARGET_CMDS
	$(INSTALL) -D -m 0755 $$(find $(LUME_ADB_BUILDDIR) -name adb -type f -perm -u+x | head -n 1) $(TARGET_DIR)/usr/bin/adb
endef

$(eval $(cmake-package))
