# Lume no Linux: compila o MESMO código do app do PS4 (ps4/SDL2) com a camada compat/ no lugar do sistema do PS4.
#
#   make                 -> build/lume
#   make app0 DEST=dir   -> dir/ no formato do /app0 do PS4 (lume, assets/, sce_module/ para os cores)
#
# Processador do Bartop (Pentium G2030): x86-64-v2 (SSE4.2), SEM AVX. Nunca use -march=ivybridge (liga AVX).
# Dependências: SDL2, libcurl, ALSA, libjpeg-turbo (acesso remoto), stb (stb_image), BearSSL 0.6 (a mesma versão de ps4/vendor/bearssl).

ROOT   := $(abspath $(CURDIR)/../..)
PS4    := $(ROOT)/ps4
SRC    := $(PS4)/SDL2
OUT    ?= build
ARCH   ?= -march=x86-64-v2 -mtune=ivybridge
PKG_CONFIG ?= pkg-config

SDL_CFLAGS := $(shell $(PKG_CONFIG) --cflags sdl2)
SDL_LIBS   := $(shell $(PKG_CONFIG) --libs sdl2)
CURL_LIBS  := $(shell $(PKG_CONFIG) --libs libcurl)
ALSA_LIBS  := $(shell $(PKG_CONFIG) --libs alsa)
JPEG_LIBS  := $(shell $(PKG_CONFIG) --libs libjpeg)
# TV ao vivo (lume_iptv.cpp): as bibliotecas do ffmpeg que a imagem já tem (o scrcpy e o gst1-libav usam)
AV_CFLAGS  := $(shell $(PKG_CONFIG) --cflags libavformat libavcodec libavutil libswscale libswresample)
AV_LIBS    := $(shell $(PKG_CONFIG) --libs libavformat libavcodec libavutil libswscale libswresample)

# compat/ vem antes: <orbis/...> resolve para os nossos cabeçalhos.
COMMON   := -O2 $(ARCH) -fno-math-errno -DLUME_LINUX -I$(CURDIR)/compat -I$(SRC) -I$(PS4)/vendor/cores/include $(SDL_CFLAGS) -w
CFLAGS   += $(COMMON)
CXXFLAGS += $(COMMON) -std=gnu++17 -fno-exceptions
TORRENT_FLAGS := -I$(PS4)/torrent/include -fexceptions
# -lm fixo (--no-as-needed): cores como o PUAE usam funções da libm sem ligar a ela, contando com o programa
LDLIBS   += $(SDL_LIBS) $(CURL_LIBS) $(ALSA_LIBS) $(JPEG_LIBS) $(AV_LIBS) -lbearssl -lpthread -ldl -Wl,--no-as-needed -lm

APP_C    := $(wildcard $(SRC)/*.c)
APP_CXX  := $(wildcard $(SRC)/*.cpp)
TORRENT  := $(filter-out %/shim.cpp,$(wildcard $(PS4)/torrent/src/*.cpp))
COMPAT   := $(CURDIR)/compat/orbis_linux.cpp $(CURDIR)/compat/stb_image_impl.cpp $(wildcard $(CURDIR)/compat/*.h)

OBJS := $(patsubst $(PS4)/%.c,$(OUT)/obj/%.o,$(APP_C)) \
        $(patsubst $(PS4)/%.cpp,$(OUT)/obj/%.o,$(APP_CXX)) \
        $(patsubst $(PS4)/%.cpp,$(OUT)/obj/%.o,$(TORRENT)) \
        $(OUT)/obj/compat/orbis_linux.o $(OUT)/obj/compat/stb_image_impl.o $(OUT)/obj/compat/lume_remoto.o $(OUT)/obj/compat/lume_wifi.o $(OUT)/obj/compat/lume_modo.o $(OUT)/obj/compat/lume_controles.o $(OUT)/obj/compat/lume_spotify.o $(OUT)/obj/compat/lume_tv_app.o $(OUT)/obj/compat/lume_web.o $(OUT)/obj/compat/lume_m3u.o $(OUT)/obj/compat/lume_iptv.o $(OUT)/obj/compat/lume_iptv_conta.o

all: $(OUT)/lume $(OUT)/lume-medir $(OUT)/lume-trocar $(OUT)/lume-tv-controle

# Troca o sistema inteiro de uma vez na atualização (lume-atualizacao)
$(OUT)/lume-trocar: $(CURDIR)/../tools/lume-trocar.c
	@mkdir -p $(dir $@)
	$(CC) -O2 $(ARCH) -Wl,-z,now -o $@ $<

# Modo TV: o controle vira mouse e teclado no navegador e fecha o espelhamento (lume-tv)
$(OUT)/lume-tv-controle: $(CURDIR)/../tools/lume-tv-controle.c $(CURDIR)/../tools/lume_tv_mapa.h
	@mkdir -p $(dir $@)
	$(CC) -O2 $(ARCH) $(SDL_CFLAGS) -o $@ $< $(SDL_LIBS)

# Medidor de desempenho dos emuladores (sem tela): /app0/lume-medir CORE ROM [segundos]
$(OUT)/lume-medir: $(CURDIR)/../tools/lume-medir.c $(SRC)/lume_jogadores.h $(SRC)/lume_perf.h $(CURDIR)/compat/lume_linux_gl.h
	@mkdir -p $(dir $@)
	$(CC) -O2 $(ARCH) -DLUME_LINUX -I$(SRC) -I$(PS4)/vendor/cores/include -o $@ $< -ldl -lm   # -lm: cores que usam funções de matemática da libm (ex.: Amiga, log10l), como no Lume

$(OUT)/lume: $(OBJS)
	$(CXX) $(ARCH) -o $@ $^ $(LDFLAGS) $(LDLIBS)

$(OUT)/obj/%.o: $(PS4)/%.c
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -c $< -o $@

$(OUT)/obj/torrent/%.o: $(PS4)/torrent/%.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) $(TORRENT_FLAGS) -c $< -o $@

$(OUT)/obj/%.o: $(PS4)/%.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/orbis_linux.o: $(COMPAT) $(CURDIR)/compat/orbis/orbis_compat.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

# Mesma estrutura do pacote do PS4: o Lume procura /app0/assets e /app0/sce_module.
app0: $(OUT)/lume $(OUT)/lume-medir $(OUT)/lume-trocar $(OUT)/lume-tv-controle
	@test -n "$(DEST)" || (echo "uso: make app0 DEST=pasta" && false)
	mkdir -p $(DEST)/sce_module
	cp $(OUT)/lume $(DEST)/lume
	cp $(OUT)/lume-medir $(DEST)/lume-medir
	cp $(OUT)/lume-trocar $(DEST)/lume-trocar
	cp $(OUT)/lume-tv-controle $(DEST)/lume-tv-controle
	cp -r $(PS4)/assets $(DEST)/assets
	cp -r $(CURDIR)/bios-livre $(DEST)/assets/bios-livre

clean:
	rm -rf $(OUT)

.PHONY: all app0 clean

$(OUT)/obj/compat/lume_remoto.o: $(CURDIR)/compat/lume_remoto.cpp $(CURDIR)/compat/lume_remoto.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_wifi.o: $(CURDIR)/compat/lume_wifi.cpp $(CURDIR)/compat/lume_wifi.h $(SRC)/lume_core.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/stb_image_impl.o: $(CURDIR)/compat/stb_image_impl.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_controles.o: $(CURDIR)/compat/lume_controles.cpp $(CURDIR)/compat/lume_controles.h $(SRC)/lume_core.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_modo.o: $(CURDIR)/compat/lume_modo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_spotify.o: $(CURDIR)/compat/lume_spotify.cpp $(CURDIR)/compat/lume_spotify.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_tv_app.o: $(CURDIR)/compat/lume_tv_app.cpp $(CURDIR)/compat/lume_tv_app.h $(SRC)/lume_core.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

# Chrome fora da tela controlado pelo DevTools (Spotify Web no painel lateral); teste em linux/tests/web
$(OUT)/obj/compat/lume_web.o: $(CURDIR)/compat/lume_web.cpp $(CURDIR)/compat/lume_web.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

# TV ao vivo: leitor de listas M3U (teste em linux/tests/iptv) e listas, logos e tocador (ffmpeg)
$(OUT)/obj/compat/lume_m3u.o: $(CURDIR)/compat/lume_m3u.cpp $(CURDIR)/compat/lume_m3u.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_iptv_conta.o: $(CURDIR)/compat/lume_iptv_conta.cpp $(CURDIR)/compat/lume_iptv_conta.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(OUT)/obj/compat/lume_iptv.o: $(CURDIR)/compat/lume_iptv.cpp $(CURDIR)/compat/lume_iptv.h $(CURDIR)/compat/lume_m3u.h $(CURDIR)/compat/lume_iptv_conta.h
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) $(AV_CFLAGS) -c $< -o $@
