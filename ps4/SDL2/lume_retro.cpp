// Lume Retro — frontend libretro embutido no Lume (PS4).
//
// Os cores (vendor/cores/lib/*.o) são compilados por tools/retro/build-core.mjs com as funções
// retro_* renomeadas para <prefixo>_retro_*; aqui eles viram uma tabela. Este arquivo cuida de:
//   - achar os backups do usuário (/data/lume/roms/<console>, pendrive) e casar com a base de dados
//     (assets/retrodb/<console>.tsv: nome, gênero, ano, capa do libretro-thumbnails);
//   - rodar o jogo: imagem (converte e escala para 1920x1080), som (reamostra para 48 kHz no
//     sceAudioOut), controle (scePad, vários jogadores), saves (SRAM) e estados, menu de pausa.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <stdarg.h>
#include <dirent.h>
#include <sys/stat.h>
#include <SDL2/SDL.h>

#include <orbis/libkernel.h>
#include <orbis/Pad.h>
#include <orbis/AudioOut.h>
#include <orbis/UserService.h>
#ifdef LUME_LINUX
#include "lume_linux_tela.h"   // linux/app/compat
#include "lume_linux_gpu.h"   // a placa de vídeo amplia a imagem de todos os emuladores
#include "lume_remoto.h"      // a tela também vai para o Lume do computador
#include "lume_linux_gl.h"     // placa de vídeo para os emuladores que desenham com ela (N64)
#endif

#include "libretro.h"
#include "lume_core.h"
#include "lume_retro.h"
#include "lume_nomes_consoles.h"
#include "lume_png.h"
#include "lume_imagem.h"
#include "lume_ritmo.h"
#include "lume_ambiente.h"   // chamadas do emulador sem dados (NULL)
#include "lume_jogadores.h"  // adaptadores de vários jogadores
#include "lume_perf.h"       // relógio para os emuladores (Lutro)
#include "lume_console.h"    // ajustes por console (MSX, Atari 5200)
#include "lume_abertura.h"   // abertura original do console (BIOS)
#include "lume_saves.h"      // memory card e bateria: caminho e gravação
#include "lume_pulo.h"   // pular quadros só com o jogo atrasado de verdade
#include "lume_falta_bios.h"   // jogo recusado por falta de BIOS: mensagem em português
// (cores: módulos .prx carregados sob demanda — ver loadCore)
#include "lume_https.h"
#include "lume_botoes.h"
#include "lume_estados.h"
#include <time.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>

extern "C" char* stbi_zlib_decode_noheader_malloc(const char* buffer, int len, int* outlen); // _common/png.cpp

#define FB_MAX_W 1920
#ifdef LUME_LINUX
#define FB_W (lume_screen_width())   // Bartop: 1440 numa tela 4:3
#else
#define FB_W FB_MAX_W
#endif
#define FB_H 1080
#define DATA      "/data/lume"
#define ROMS_DIR  DATA "/roms"
#define BIOS_DIR  DATA "/bios"
#define SAVE_DIR  DATA "/saves"
#define STATE_DIR DATA "/states"
#define TMP_DIR   DATA "/tmp"
#define DB_DIR    "/app0/assets/retrodb"

// ------------------------------------------------------------------ tabela de cores
struct CoreApi {
    const char* name;
    void (*set_environment)(retro_environment_t);
    void (*set_video_refresh)(retro_video_refresh_t);
    void (*set_audio_sample)(retro_audio_sample_t);
    void (*set_audio_sample_batch)(retro_audio_sample_batch_t);
    void (*set_input_poll)(retro_input_poll_t);
    void (*set_input_state)(retro_input_state_t);
    void (*init)(void);
    void (*deinit)(void);
    void (*get_system_info)(struct retro_system_info*);
    void (*get_system_av_info)(struct retro_system_av_info*);
    void (*set_controller_port_device)(unsigned, unsigned);
    void (*reset)(void);
    void (*run)(void);
    size_t (*serialize_size)(void);
    bool (*serialize)(void*, size_t);
    bool (*unserialize)(const void*, size_t);
    bool (*load_game)(const struct retro_game_info*);
    void (*unload_game)(void);
    void* (*get_memory_data)(unsigned);
    size_t (*get_memory_size)(unsigned);
};

// Cada core é um módulo separado (sce_module/lume_<core>.prx, gerado por tools/retro/build-prx.mjs),
// carregado só quando um jogo daquele console abre. As funções retro_* vêm com o prefixo do core
// (ex.: snes9x2010_retro_run) e são buscadas com sceKernelDlsym.
enum { K_FCEUMM, K_SNES9X, K_GAMBATTE, K_MGBA, K_GENESIS, K_PCSX, K_STELLA, K_MAME,
       K_PCE, K_NGP, K_WSWAN, K_VB, K_HANDY, K_PROSYSTEM, K_ATARI800, K_FMSX, K_COLECO, K_VECX, K_INTV, K_O2EM, K_POKEMINI,
       K_FUSE, K_ZX81, K_CAP32, K_THEODORE, K_GW, K_NXENGINE, K_MRBOOM, K_PRBOOM, K_TYRQUAKE, K_LUTRO, K_FBNEO, K_NEOCD,
       K_DESMUME, K_YABAUSE, K_PICODRIVE, K_VJAGUAR, K_VICE, K_PUAE, K_DOSBOX, K_PCFX, K_MUPEN, K_PLAY, K_COUNT };   // estes 10: só no Linux (por enquanto)
struct CoreMod { const char* name; const char* file; const char* prefix; bool tried, ok; char err[160]; int handle; };
static CoreMod MODS[K_COUNT] = {
    {"FCEUmm", "fceumm", "fceumm"}, {"Snes9x 2010", "snes9x2010", "snes9x2010"}, {"Gambatte", "gambatte", "gambatte"},
    {"mGBA", "mgba", "mgba"}, {"Genesis Plus GX", "genesis_plus_gx", "genesis"}, {"PCSX ReARMed", "pcsx_rearmed", "pcsx"},
    {"Stella 2014", "stella2014", "stella2014"}, {"MAME 2003-Plus", "mame2003_plus", "mame2003"},
    {"Beetle SuperGrafx", "mednafen_supergrafx", "supergrafx"}, {"Beetle NeoPop", "mednafen_ngp", "ngp"},
    {"Beetle Cygne", "mednafen_wswan", "wswan"}, {"Beetle VB", "mednafen_vb", "vb"}, {"Handy", "handy", "handy"},
    {"ProSystem", "prosystem", "prosystem"}, {"Atari800", "atari800", "atari800"}, {"fMSX", "fmsx", "fmsx"},
    {"Gearcoleco", "gearcoleco", "gearcoleco"}, {"vecx", "vecx", "vecx"}, {"FreeIntv", "freeintv", "freeintv"},
    {"O2EM", "o2em", "o2em"}, {"PokeMini", "pokemini", "pokemini"}, {"Fuse", "fuse", "fuse"}, {"EightyOne", "eightyone", "eightyone"},
    {"Caprice32", "cap32", "cap32"}, {"Theodore", "theodore", "theodore"}, {"Game & Watch", "gw", "gw"},
    {"NXEngine", "nxengine", "nxengine"}, {"Mr.Boom", "mrboom", "mrboom"}, {"PrBoom", "prboom", "prboom"},
    {"TyrQuake", "tyrquake", "tyrquake"}, {"Lutro", "lutro", "lutro"}, {"FinalBurn Neo", "fbneo", "fbneo"}, {"NeoCD", "neocd", "neocd"},
    {"DeSmuME 2015", "desmume2015", "desmume2015"}, {"Yabause", "yabause", "yabause"}, {"PicoDrive", "picodrive", "picodrive"},
    {"Virtual Jaguar", "virtualjaguar", "virtualjaguar"}, {"VICE x64sc", "vice_x64sc", "vice_x64sc"}, {"PUAE", "puae", "puae"},
    {"DOSBox Pure", "dosbox_pure", "dosbox_pure"}, {"Beetle PC-FX", "mednafen_pcfx", "pcfx"},
    {"Mupen64Plus-Next", "mupen64plus_next", "mupen64plus_next"},   // N64: desenha com a placa de vídeo (lume_linux_gl.h)
    {"Play!", "play", "play"},   // PS2, experimental: placa de vídeo, sem a BIOS do console
};
static bool coreFileExists(int k) { char p[160]; snprintf(p, sizeof p, "/app0/sce_module/lume_%s.prx", MODS[k].file); struct stat st; return stat(p, &st) == 0; }
static CoreApi CORES[K_COUNT];
static const char* loadCore(int k) { // nullptr = pronto; senão a mensagem de erro
    CoreMod& m = MODS[k]; CoreApi& c = CORES[k]; c.name = m.name;
    if (m.ok) return nullptr;
    if (m.tried) return m.err;
    m.tried = true;
    char path[160]; snprintf(path, sizeof path, "/app0/sce_module/lume_%s.prx", m.file);
    uint32_t t0 = SDL_GetTicks();
    int h = (int)sceKernelLoadStartModule(path, 0, nullptr, 0, nullptr, nullptr);
    if (h < 0) { snprintf(m.err, sizeof m.err, "Não deu para carregar o emulador %s (0x%08X)", m.name, (unsigned)h); printf("[retro] %s\n", m.err); return m.err; }
    struct { void* dst; const char* fn; } T[] = {
        {&c.set_environment, "set_environment"}, {&c.set_video_refresh, "set_video_refresh"}, {&c.set_audio_sample, "set_audio_sample"},
        {&c.set_audio_sample_batch, "set_audio_sample_batch"}, {&c.set_input_poll, "set_input_poll"}, {&c.set_input_state, "set_input_state"},
        {&c.init, "init"}, {&c.deinit, "deinit"}, {&c.get_system_info, "get_system_info"}, {&c.get_system_av_info, "get_system_av_info"},
        {&c.set_controller_port_device, "set_controller_port_device"}, {&c.reset, "reset"}, {&c.run, "run"},
        {&c.serialize_size, "serialize_size"}, {&c.serialize, "serialize"}, {&c.unserialize, "unserialize"},
        {&c.load_game, "load_game"}, {&c.unload_game, "unload_game"}, {&c.get_memory_data, "get_memory_data"}, {&c.get_memory_size, "get_memory_size"},
    };
    for (auto& t : T) {
        char s[96]; snprintf(s, sizeof s, "%s_retro_%s", m.prefix, t.fn);
        void* p = nullptr;
        if (sceKernelDlsym(h, s, &p) != 0 || !p) { snprintf(m.err, sizeof m.err, "O emulador %s está incompleto (%s)", m.name, s); printf("[retro] %s\n", m.err); return m.err; }
        memcpy(t.dst, &p, sizeof p);
    }
    m.ok = true; m.handle = h;
    printf("[retro] emulador %s carregado em %u ms\n", m.name, (unsigned)(SDL_GetTicks() - t0));
    return nullptr;
}

#ifdef LUME_LINUX
// Cada jogo começa com o emulador recém-carregado: os cores guardam restos do jogo anterior (lume_linux_modulos.h).
static void unloadCores() {
    for (int k = 0; k < K_COUNT; k++) if (MODS[k].ok) {
        if (sceKernelStopUnloadModule(MODS[k].handle, 0, nullptr, 0, nullptr, nullptr) != 0) printf("[retro] o emulador %s nao saiu da memoria\n", MODS[k].name);
        MODS[k].ok = MODS[k].tried = false; CORES[k] = CoreApi();
    }
}
#endif

// ------------------------------------------------------------------ consoles
// Um console por linha. folder = pasta principal (criada em /data/lume/roms e usada para saves, estados e
// a base assets/retrodb/<folder>.tsv); alias = outros nomes de pasta aceitos (os do Batocera/RetroBat/
// RetroArch), sem diferenciar maiúsculas. A ordem aqui é a ordem dos cards na aba Emuladores.
enum { SF_CUE = 1,      // discos: .cue/.m3u escondem as faixas .bin/.img; na rede baixa as faixas junto
       SF_ARCADE = 2,   // romset .zip vai direto para o core; BIOS (neogeo.zip...) não aparece como jogo
       SF_NOGAME = 4,   // o jogo vem dentro do core (não precisa de arquivo)
       SF_BUNDLED = 8 };// jogo gratuito que vem no PKG (assets/misc/<folder>.pak), usado se a pasta estiver vazia
struct SysDef {
    const char* folder; const char* alias; const char* exts; int core; const char* thumbRepo; int flags;
    const char* name; const char* label; const char* shortName; uint32_t rgb;
};
static const SysDef SYSTEMS[] = {
    {"nes", "famicom|fds|nesh|nintendo|nes-japan", "nes|fds|unf|unif|zip", K_FCEUMM, "Nintendo_-_Nintendo_Entertainment_System", 0, "Nintendo", "NINTENDO", "NES", 0xFF5C5C},
    {"snes", "sfc|snesbr|snesh|superfamicom|snes-msu1|satellaview|sufami|snes-japan", "smc|sfc|swc|fig|bs|st|zip", K_SNES9X, "Nintendo_-_Super_Nintendo_Entertainment_System", 0, "Super Nintendo", "SUPER NINTENDO", "SNES", 0xB08CFF},
    {"gb", "gbh|gb2players|gameboy", "gb|zip", K_GAMBATTE, "Nintendo_-_Game_Boy", 0, "Game Boy", "GAME BOY", "GB", 0xA0C85A},
    {"gbc", "gbch|gbc2players|gameboycolor", "gbc|zip", K_GAMBATTE, "Nintendo_-_Game_Boy_Color", 0, "Game Boy Color", "GAME BOY COLOR", "GBC", 0x78DCA0},
    {"gba", "gbah|gameboyadvance", "gba|zip", K_MGBA, "Nintendo_-_Game_Boy_Advance", 0, "Game Boy Advance", "GAME BOY ADVANCE", "GBA", 0x6E82FF},
    {"megadrive", "genesis|megadrivebr|megadrive-japan|genh|md", "md|gen|smd|bin|68k|sgd|zip", K_GENESIS, "Sega_-_Mega_Drive_-_Genesis", 0, "Mega Drive", "MEGA DRIVE", "MD", 0x46A0FF},
    {"mastersystem", "mastersystembr|sms|mark3", "sms|zip", K_GENESIS, "Sega_-_Master_System_-_Mark_III", 0, "Master System", "MASTER SYSTEM", "SMS", 0xFF785A},
    {"gamegear", "gamegearh|gg", "gg|zip", K_GENESIS, "Sega_-_Game_Gear", 0, "Game Gear", "GAME GEAR", "GG", 0x50D2E6},
    {"segacd", "megacd|sega-cd|mega-cd", "cue|chd|iso|m3u", K_GENESIS, "Sega_-_Mega-CD_-_Sega_CD", SF_CUE, "Mega CD", "MEGA CD / SEGA CD", "MCD", 0x5A8CE6},
    {"sg1000", "sg-1000|sc-3000|sc3000", "sg|sc|zip", K_GENESIS, "Sega_-_SG-1000", 0, "SG-1000", "SEGA SG-1000", "SG", 0x8CA0C8},
    {"ps1", "psx|playstation|psone", "cue|chd|pbp|m3u|iso|img|bin", K_PCSX, "Sony_-_PlayStation", SF_CUE, "PlayStation", "PLAYSTATION", "PS1", 0xFFBC54},
    {"arcade", "mame|mame2003|mame2003plus|cps1|cps2|neogeo", "zip", K_MAME, "MAME", SF_ARCADE, "Fliperama", "FLIPERAMA (MAME)", "MAME", 0xFFD246},
    {"fbneo", "fba|finalburn|cps3|neogeo64|fbneo-arcade", "zip|7z", K_FBNEO, "FBNeo_-_Arcade_Games", SF_ARCADE, "FinalBurn Neo", "FLIPERAMA (FBNEO)", "FBNEO", 0xFF9A3C},
    {"neocd", "neogeocd|neogeo-cd", "cue|chd", K_NEOCD, "SNK_-_Neo_Geo_CD", SF_CUE, "Neo Geo CD", "NEO GEO CD", "NGCD", 0xE6C850},
    {"pcengine", "tg16|turbografx|turbografx16|pce", "pce|zip", K_PCE, "NEC_-_PC_Engine_-_TurboGrafx_16", 0, "PC Engine", "PC ENGINE / TURBOGRAFX", "PCE", 0xF0645A},
    {"pcenginecd", "tg-cd|tgcd|turbografxcd|pcecd", "cue|ccd|chd|toc|m3u", K_PCE, "NEC_-_PC_Engine_CD_-_TurboGrafx-CD", SF_CUE, "PC Engine CD", "PC ENGINE CD", "PCECD", 0xD2505A},
    {"supergrafx", "sgx", "sgx|pce|zip", K_PCE, "NEC_-_PC_Engine_SuperGrafx", 0, "SuperGrafx", "PC ENGINE SUPERGRAFX", "SGX", 0xC8648C},
    {"ngp", "neogeopocket", "ngp|zip", K_NGP, "SNK_-_Neo_Geo_Pocket", 0, "Neo Geo Pocket", "NEO GEO POCKET", "NGP", 0xB4B4C8},
    {"ngpc", "neogeopocketcolor", "ngc|ngpc|npc|zip", K_NGP, "SNK_-_Neo_Geo_Pocket_Color", 0, "Neo Geo Pocket Color", "NEO GEO POCKET COLOR", "NGPC", 0x64C8F0},
    {"wonderswan", "wswan|ws", "ws|zip", K_WSWAN, "Bandai_-_WonderSwan", 0, "WonderSwan", "WONDERSWAN", "WS", 0xA0A0B4},
    {"wonderswancolor", "wswanc|wsc", "wsc|pc2|zip", K_WSWAN, "Bandai_-_WonderSwan_Color", 0, "WonderSwan Color", "WONDERSWAN COLOR", "WSC", 0x8C78F0},
    {"virtualboy", "vb|vboy", "vb|vboy|zip", K_VB, "Nintendo_-_Virtual_Boy", 0, "Virtual Boy", "VIRTUAL BOY", "VB", 0xE63C3C},
    {"atarilynx", "lynx", "lnx|lyx|o|zip", K_HANDY, "Atari_-_Lynx", 0, "Atari Lynx", "ATARI LYNX", "LYNX", 0xF0A03C},
    {"atari2600", "a2600|2600", "a26|bin|zip", K_STELLA, "Atari_-_2600", 0, "Atari 2600", "ATARI 2600", "2600", 0xFFAA3C},
    {"atari5200", "a5200|5200", "a52|bin|zip", K_ATARI800, "Atari_-_5200", 0, "Atari 5200", "ATARI 5200", "5200", 0xE68C46},
    {"atari7800", "a7800|7800", "a78|bin|zip", K_PROSYSTEM, "Atari_-_7800", 0, "Atari 7800", "ATARI 7800", "7800", 0xDC7850},
    {"atari800", "atari8bit|atarixe|atarixl|a800", "atr|atx|xfd|dcm|xex|com|exe|cas|car|rom|bin|zip", K_ATARI800, "Atari_-_8-bit_Family", 0, "Atari 800 / XL / XE", "ATARI 8-BIT", "A800", 0xC8825A},
    {"colecovision", "coleco|cv", "col|cv|rom|bin|zip", K_COLECO, "Coleco_-_ColecoVision", 0, "ColecoVision", "COLECOVISION", "CV", 0x5A8CDC},
    {"intellivision", "intv|intellivision2", "int|bin|rom|zip", K_INTV, "Mattel_-_Intellivision", 0, "Intellivision", "INTELLIVISION", "INTV", 0xC8A064},
    {"o2em", "odyssey2|videopac|odyssey|videopacplus", "bin|zip", K_O2EM, "Magnavox_-_Odyssey2", 0, "Odyssey² / Videopac", "ODYSSEY² / VIDEOPAC", "O2", 0x64B4A0},
    {"vectrex", "gce", "vec|gam|bin|zip", K_VECX, "GCE_-_Vectrex", 0, "Vectrex", "VECTREX", "VEC", 0x8CF08C},
    {"msx", "msx1", "rom|mx1|mx2|dsk|cas|zip", K_FMSX, "Microsoft_-_MSX", 0, "MSX", "MSX", "MSX", 0x5AB4FF},
    {"msx2", "msx2+|msx2plus|msxturbor", "rom|mx1|mx2|dsk|cas|zip", K_FMSX, "Microsoft_-_MSX2", 0, "MSX2", "MSX2 / MSX2+", "MSX2", 0x469BE6},
    {"zxspectrum", "spectrum|zxspec|zx", "tzx|tap|z80|rzx|scl|trd|dsk|sna|szx|zip", K_FUSE, "Sinclair_-_ZX_Spectrum", 0, "ZX Spectrum", "ZX SPECTRUM", "ZX", 0xF05A78},
    {"zx81", "zx-81|ts1000", "p|tzx|t81|zip", K_ZX81, "Sinclair_-_ZX_81", 0, "ZX81", "SINCLAIR ZX81", "ZX81", 0xB4788C},
    {"amstradcpc", "cpc|gx4000|amstrad", "dsk|sna|tap|cdt|voc|cpr|m3u|zip", K_CAP32, "Amstrad_-_CPC", 0, "Amstrad CPC", "AMSTRAD CPC", "CPC", 0x3CC8B4},
    {"thomson", "to8|mo5|moto", "fd|sap|k7|m7|m5|rom|zip", K_THEODORE, "Thomson_-_MOTO", 0, "Thomson MO/TO", "THOMSON MO/TO", "MO/TO", 0x78A0DC},
    {"pokemini", "pokemonmini", "min|zip", K_POKEMINI, "Nintendo_-_Pokemon_Mini", 0, "Pokémon Mini", "POKÉMON MINI", "PMINI", 0xF0D23C},
    {"gameandwatch", "gw|gamewatch|lcdgames", "mgw|zip", K_GW, "Handheld_Electronic_Game", 0, "Game & Watch", "GAME & WATCH", "G&W", 0xC8C8A0},
    {"cavestory", "nxengine", "exe", K_NXENGINE, "", SF_BUNDLED, "Cave Story", "CAVE STORY (NXENGINE)", "CAVE", 0xC86450},
    {"prboom", "doom", "wad|iwad|pwad", K_PRBOOM, "DOOM", 0, "Doom", "DOOM (PRBOOM)", "DOOM", 0xC83C28},
    {"tyrquake", "quake", "pak", K_TYRQUAKE, "Quake", 0, "Quake", "QUAKE (TYRQUAKE)", "QUAKE", 0x8C6446},
    {"lutro", "love", "lutro|lua|love", K_LUTRO, "Lutro", 0, "Lutro", "LUTRO (JOGOS LUA)", "LUTRO", 0xF078C8},
    {"mrboom", "", "", K_MRBOOM, "", SF_NOGAME, "Mr.Boom", "MR.BOOM (ATÉ 8 JOGADORES)", "BOOM", 0xFF8C28},
    // Consoles do Lume Desktop que rodam no PC (Linux): mesmos nomes de pasta do desktop (desktop/retro-consoles.js)
    {"sega32x", "32x|s32x|sega-32x", "32x|zip", K_PICODRIVE, "Sega_-_32X", 0, "Sega 32X", "SEGA 32X", "32X", 0xE65A78},
    {"saturn", "segasaturn|sat", "cue|chd|iso|m3u", K_YABAUSE, "Sega_-_Saturn", SF_CUE, "Sega Saturn", "SEGA SATURN", "SAT", 0x8C96AA},
    {"nds", "ds|nintendods", "nds|zip", K_DESMUME, "Nintendo_-_Nintendo_DS", 0, "Nintendo DS", "NINTENDO DS", "DS", 0xC8CCD8},
    {"n64", "nintendo64|n64dd", "n64|v64|z64|zip", K_MUPEN, "Nintendo_-_Nintendo_64", 0, "Nintendo 64", "NINTENDO 64", "N64", 0x3CC878},
    {"ps2", "playstation2", "iso|chd|cso|isz|cue|elf", K_PLAY, "Sony_-_PlayStation_2", SF_CUE, "PlayStation 2", "PLAYSTATION 2 (EXPERIMENTAL)", "PS2", 0x4A6EE0},
    {"pcfx", "pc-fx", "cue|chd|m3u", K_PCFX, "NEC_-_PC-FX", SF_CUE, "PC-FX", "NEC PC-FX", "PCFX", 0xD28CDC},
    {"jaguar", "atarijaguar|jag", "j64|jag|zip", K_VJAGUAR, "Atari_-_Jaguar", 0, "Atari Jaguar", "ATARI JAGUAR", "JAG", 0xE05050},
    {"c64", "commodore64|c64sc", "d64|t64|prg|crt|tap|g64|zip", K_VICE, "Commodore_-_64", 0, "Commodore 64", "COMMODORE 64", "C64", 0x8C8CFF},
    {"amiga", "amiga500|amiga1200|amigacd32", "adf|hdf|lha|ipf|zip", K_PUAE, "Commodore_-_Amiga", 0, "Amiga", "COMMODORE AMIGA", "AMIGA", 0xFF8C5A},
    {"dos", "msdos|pc|dosbox", "dosz|zip|exe|com|bat", K_DOSBOX, "DOS", 0, "MS-DOS", "MS-DOS (DOSBOX PURE)", "DOS", 0x78B4DC},
};
static const int NSYS = (int)(sizeof SYSTEMS / sizeof SYSTEMS[0]);
static_assert(sizeof SYSTEMS / sizeof SYSTEMS[0] <= LUME_SYS_MAX, "LUME_SYS_MAX pequeno demais");
static bool sysOn[LUME_SYS_MAX];   // o módulo do core existe no PKG
// nome de pasta -> console (-1 = nenhum)
static bool nameIn(const char* name, const char* list) {
    size_t n = strlen(name); if (!n) return false;
    for (const char* p = list; *p;) {
        const char* e = strchr(p, '|'); size_t k = e ? (size_t)(e - p) : strlen(p);
        if (k == n && strncasecmp(p, name, n) == 0) return true;
        if (!e) break; p = e + 1;
    }
    return false;
}
static int sysOfFolder(const char* name) {
    for (int s = 0; s < NSYS; s++) if (sysOn[s] && (!strcasecmp(SYSTEMS[s].folder, name) || nameIn(name, SYSTEMS[s].alias))) return s;
    return -1;
}
// Texto de baixo do card do console (fabricante · ano de lançamento).
static const struct { const char* folder; const char* sub; } SYSINFO[] = {
    {"nes", "Nintendo · 1983"}, {"snes", "Nintendo · 1990"}, {"gb", "Nintendo · 1989"}, {"gbc", "Nintendo · 1998"},
    {"gba", "Nintendo · 2001"}, {"megadrive", "Sega · 1988"}, {"mastersystem", "Sega · 1985"}, {"gamegear", "Sega · 1990"},
    {"segacd", "Sega · 1991"}, {"sg1000", "Sega · 1983"}, {"ps1", "Sony · 1994"}, {"ps2", "Sony · 2000 · experimental"}, {"arcade", "Arcade · MAME"},
    {"fbneo", "Arcade · FBNeo"}, {"neocd", "SNK · 1994"}, {"pcengine", "NEC · 1987"}, {"pcenginecd", "NEC · 1988"},
    {"supergrafx", "NEC · 1989"}, {"ngp", "SNK · 1998"}, {"ngpc", "SNK · 1999"}, {"wonderswan", "Bandai · 1999"},
    {"wonderswancolor", "Bandai · 2000"}, {"virtualboy", "Nintendo · 1995"}, {"atarilynx", "Atari · 1989"},
    {"atari2600", "Atari · 1977"}, {"atari5200", "Atari · 1982"}, {"atari7800", "Atari · 1986"}, {"atari800", "Atari · 1979"},
    {"colecovision", "Coleco · 1982"}, {"intellivision", "Mattel · 1979"}, {"o2em", "Magnavox · 1978"}, {"vectrex", "GCE · 1982"},
    {"msx", "MSX · 1983"}, {"msx2", "MSX · 1985"}, {"zxspectrum", "Sinclair · 1982"}, {"zx81", "Sinclair · 1981"},
    {"amstradcpc", "Amstrad · 1984"}, {"thomson", "Thomson · 1984"}, {"pokemini", "Nintendo · 2001"},
    {"sega32x", "Sega · 1994"}, {"saturn", "Sega · 1994"}, {"nds", "Nintendo · 2004"}, {"pcfx", "NEC · 1994"},
    {"jaguar", "Atari · 1993"}, {"c64", "Commodore · 1982"}, {"amiga", "Commodore · 1985"}, {"dos", "PC · 1981"},
    {"gameandwatch", "Nintendo · 1980"}, {"cavestory", "Studio Pixel · 2004"}, {"prboom", "id Software · 1993"},
    {"tyrquake", "id Software · 1996"}, {"lutro", "Jogos em Lua"}, {"mrboom", "Remdy · 1997"},
};
// Foto do console (assets/consoles/<pasta>.png, PNG sem fundo; créditos em assets/consoles/CREDITOS.txt).
static void loadSystemArt(int s) {
    char p[160]; snprintf(p, sizeof p, "/app0/assets/consoles/%s.png", SYSTEMS[s].folder);
    FILE* f = fopen(p, "rb"); if (!f) return;
    fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
    uint8_t* buf = (n > 0 && n < (8 << 20)) ? (uint8_t*)malloc(n) : nullptr;
    if (buf && fread(buf, 1, n, f) == (size_t)n) {
        int w = 0, h = 0; uint8_t* px = lume_png_decode(buf, (int)n, &w, &h);
        if (px) { lume_set_system_art(s, px, w, h); lume_png_free(px); } else printf("[retro] foto inválida: %s\n", p);
    }
    free(buf); fclose(f);
}
static void registerSystems() {
    static bool done = false; if (done) return; done = true;
    for (int s = 0; s < NSYS; s++) {
        const SysDef& S = SYSTEMS[s];
        sysOn[s] = coreFileExists(S.core);
        if (!sysOn[s]) printf("[retro] %s: sem o módulo lume_%s.prx, console desligado\n", S.name, MODS[S.core].file);
        // os desligados também são registrados (ids fixos), mas sem core: não ganham card nem jogos
        lume_register_system(s, S.name, S.label, S.shortName, S.rgb, sysOn[s] ? MODS[S.core].name : nullptr, S.folder);
        for (const auto& i : SYSINFO) if (!strcmp(i.folder, S.folder)) { lume_system_info(s, i.sub); break; }
        if (sysOn[s]) loadSystemArt(s);
    }
}
static const char* ROOTS[] = {ROMS_DIR, "/mnt/usb0/lume/roms", "/mnt/usb1/lume/roms"};

// ------------------------------------------------------------------ utilidades
static void mkdirs(const char* path) { // mkdir -p
    char tmp[300]; snprintf(tmp, sizeof tmp, "%s", path);
    for (char* p = tmp + 1; *p; p++) if (*p == '/') { *p = 0; sceKernelMkdir(tmp, 0777); *p = '/'; }
    sceKernelMkdir(tmp, 0777);
}
static const char* extOf(const char* name) { const char* d = strrchr(name, '.'); return d ? d + 1 : ""; }
static bool extIn(const char* ext, const char* list) {
    size_t n = strlen(ext); if (!n) return false;
    for (const char* p = list; *p;) {
        const char* e = strchr(p, '|'); size_t k = e ? (size_t)(e - p) : strlen(p);
        if (k == n && strncasecmp(p, ext, n) == 0) return true;
        if (!e) break; p = e + 1;
    }
    return false;
}
static void baseName(const char* path, char* out, int n) { // sem pasta e sem extensão
    const char* s = strrchr(path, '/'); s = s ? s + 1 : path;
    snprintf(out, n, "%s", s); char* d = strrchr(out, '.'); if (d) *d = 0;
}

// ------------------------------------------------------------------ fila de ROMs (listas de ROMs, main.cpp)
void lume_retro_register(void) { registerSystems(); }
// Console de um item da lista: pelo campo "console" (pasta, outro nome aceito, nome ou sigla do card) ou,
// sem ele, pela extensão do arquivo, quando só um console usa essa extensão. -1 = não reconhecido, -2 = sem o emulador.
int lume_retro_sys_for(const char* console, const char* file) {
    registerSystems();
    if (console && *console) {
        int s = sysOfFolder(console); if (s >= 0 && !(SYSTEMS[s].flags & SF_NOGAME)) return s;
        // nome por extenso, com ou sem o fabricante. -2 = console conhecido, mas este aparelho não tem o emulador
        char limpo[96]; if (!lume_nome_limpo(console, limpo, sizeof limpo)) return -1;
        const char* pasta = lume_console_por_extenso(limpo); int desligado = -1;
        for (int k = 0; k < NSYS; k++) {
            const SysDef& S = SYSTEMS[k]; if (S.flags & SF_NOGAME) continue;
            if (!(pasta ? !strcmp(pasta, S.folder) : lume_nome_igual(limpo, S.folder) || lume_nome_na_lista(limpo, S.alias) || lume_nome_igual(limpo, S.name) || lume_nome_igual(limpo, S.label) || lume_nome_igual(limpo, S.shortName))) continue;
            if (sysOn[k]) return k;
            desligado = -2;
        }
        return desligado;
    }
    const char* e = file ? extOf(file) : "";
    static const char* AMBIG = "zip|7z|bin|rom|iso|img|cue|chd|m3u|dsk|tap|cas|exe|com|tzx|pce";
    if (!*e || extIn(e, AMBIG)) return -1;
    int found = -1;
    for (int k = 0; k < NSYS; k++) if (sysOn[k] && !(SYSTEMS[k].flags & (SF_NOGAME | SF_BUNDLED)) && extIn(e, SYSTEMS[k].exts)) {
        if (found >= 0) return -1; // mais de um console usa essa extensão
        found = k;
    }
    return found;
}
const char* lume_retro_sys_folder(int sys) { return (sys >= 0 && sys < NSYS) ? SYSTEMS[sys].folder : ""; }
// 1 = o emulador abre o arquivo como está (ex.: .zip de cartucho, .chd, romset de fliperama).
int lume_retro_sys_accepts(int sys, const char* file) { return (sys >= 0 && sys < NSYS && file) ? (extIn(extOf(file), SYSTEMS[sys].exts) ? 1 : 0) : 0; }
// 1 = fliperama: o .zip é o romset e nunca é extraído.
int lume_retro_sys_is_arcade(int sys) { return (sys >= 0 && sys < NSYS && (SYSTEMS[sys].flags & SF_ARCADE)) ? 1 : 0; }
static uint8_t* readAll(const char* path, size_t* len, size_t maxLen) {
    FILE* f = fopen(path, "rb"); if (!f) return nullptr;
    fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
    if (n < 0 || (size_t)n > maxLen) { fclose(f); return nullptr; }
    uint8_t* b = (uint8_t*)malloc(n ? n : 1); if (!b) { fclose(f); return nullptr; }
    size_t got = fread(b, 1, n, f); fclose(f);
    if (got != (size_t)n) { free(b); return nullptr; }
    *len = (size_t)n; return b;
}
static bool writeAll(const char* path, const void* d, size_t n) {
    char tmp[320]; snprintf(tmp, sizeof tmp, "%s.tmp", path);
    FILE* f = fopen(tmp, "wb"); if (!f) return false;
    bool ok = fwrite(d, 1, n, f) == n; ok = fclose(f) == 0 && ok;
    if (ok) { remove(path); ok = rename(tmp, path) == 0; } else remove(tmp);
    return ok;
}

// ------------------------------------------------------------------ base de dados dos jogos
// assets/retrodb/<pasta>.tsv: key \t title \t genre \t developer \t year \t players \t boxart \t summary
struct DbEnt { const char *key, *title, *genre, *dev, *summary; int year, players; bool boxart; char norm[80]; };
struct Db { char* text; DbEnt* e; int n; bool loaded; };
static Db dbs[LUME_SYS_MAX];

// Chave "solta" para comparar nomes: sem (tags) e [tags], sem "The", só letras e números minúsculos.
static void normName(const char* s, char* out, int n) {
    char t[256]; int k = 0, depth = 0;
    for (; *s && k < 255; s++) {
        if (*s == '(' || *s == '[') { depth++; continue; }
        if (*s == ')' || *s == ']') { if (depth) depth--; continue; }
        if (!depth) t[k++] = *s;
    }
    t[k] = 0;
    // ", The" em qualquer lugar e "The " no começo
    for (char* p = t; *p;) { if (strncasecmp(p, ", the", 5) == 0) memmove(p, p + 5, strlen(p + 5) + 1); else p++; } // (sem strcasestr no PS4)
    const char* q = t; if (strncasecmp(q, "the ", 4) == 0) q += 4;
    int j = 0;
    for (; *q && j < n - 1; q++) {
        unsigned char c = (unsigned char)*q;
        if (c >= 'A' && c <= 'Z') out[j++] = (char)(c + 32);
        else if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out[j++] = (char)c;
        else if (c >= 0x80) out[j++] = (char)c; // acentos: mantém os bytes
    }
    out[j] = 0;
}
static Db& dbFor(int sys) {
    Db& d = dbs[sys]; if (d.loaded) return d;
    d.loaded = true;
    char path[200]; snprintf(path, sizeof path, DB_DIR "/%s.tsv", SYSTEMS[sys].folder);
    size_t len = 0; d.text = (char*)readAll(path, &len, 64u << 20);
    if (!d.text) { printf("[retro] sem base de dados: %s\n", path); return d; }
    d.text = (char*)realloc(d.text, len + 1); d.text[len] = 0;
    int lines = 1; for (size_t i = 0; i < len; i++) if (d.text[i] == '\n') lines++;
    d.e = (DbEnt*)calloc(lines, sizeof(DbEnt));
    char* p = d.text;
    while (*p) {
        char* end = strchr(p, '\n'); if (end) *end = 0;
        char* f[8]; int nf = 0; f[nf++] = p;
        for (char* q = p; *q && nf < 8; q++) if (*q == '\t') { *q = 0; f[nf++] = q + 1; }
        if (nf >= 7 && f[0][0]) {
            DbEnt& e = d.e[d.n++];
            e.key = f[0]; e.title = f[1]; e.genre = f[2]; e.dev = f[3]; e.year = atoi(f[4]); e.players = atoi(f[5]);
            e.boxart = f[6][0] == '1'; e.summary = nf >= 8 ? f[7] : "";
            normName((SYSTEMS[sys].flags & SF_ARCADE) ? e.title : e.key, e.norm, sizeof e.norm);
        }
        if (!end) break; p = end + 1;
    }
    printf("[retro] base %s: %d jogos\n", SYSTEMS[sys].folder, d.n);
    return d;
}
static int regionScore(const char* romName, const char* cand) {
    static const char* R[] = {"USA", "World", "Brazil", "Europe", "Japan"};
    static const int W[] = {6, 5, 5, 3, 1};
    int s = 0;
    for (int i = 0; i < 5; i++) {
        bool inCand = strstr(cand, R[i]) != nullptr;
        if (inCand) s += W[i];
        if (inCand && strstr(romName, R[i])) s += 20; // mesma região do arquivo do usuário
    }
    if (strstr(cand, "(Beta") || strstr(cand, "(Proto") || strstr(cand, "(Demo") || strstr(cand, "(Sample")) s -= 15;
    if (strstr(cand, "(Rev")) s -= 1;
    return s;
}
// Troca os caracteres que o RetroArch não usa em nome de arquivo de capa.
static void thumbSafe(const char* s, char* out, int n) {
    int j = 0; for (; *s && j < n - 1; s++) out[j++] = strchr("&*/:`<>?\\|\"", *s) ? '_' : *s; out[j] = 0;
}
static const DbEnt* dbMatch(int sys, const char* fileBase) {
    Db& d = dbFor(sys); if (!d.n) return nullptr;
    if (SYSTEMS[sys].flags & SF_ARCADE) {
        for (int i = 0; i < d.n; i++) if (strcasecmp(d.e[i].key, fileBase) == 0) return &d.e[i];
        return nullptr;
    }
    char safe[256]; thumbSafe(fileBase, safe, sizeof safe);
    for (int i = 0; i < d.n; i++) if (strcmp(d.e[i].key, safe) == 0) return &d.e[i];
    char nk[80]; normName(fileBase, nk, sizeof nk); if (!nk[0]) return nullptr;
    const DbEnt* best = nullptr; int bestScore = -1000;
    for (int i = 0; i < d.n; i++) {
        if (strcmp(d.e[i].norm, nk) != 0) continue;
        int s = regionScore(fileBase, d.e[i].key) + (d.e[i].boxart ? 3 : 0);
        if (s > bestScore) { bestScore = s; best = &d.e[i]; }
    }
    return best;
}
static void urlEncode(const char* s, char* out, int n) {
    static const char* hx = "0123456789ABCDEF"; int j = 0;
    for (; *s && j < n - 4; s++) {
        unsigned char c = (unsigned char)*s;
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || strchr("-_.~", c)) out[j++] = (char)c;
        else { out[j++] = '%'; out[j++] = hx[c >> 4]; out[j++] = hx[c & 15]; }
    }
    out[j] = 0;
}
// Título para mostrar: sem [tags] e sem (tags), exceto "(Disc N)".
static void displayTitle(const char* s, char* out, int n) {
    int j = 0;
    while (*s && j < n - 1) {
        if (*s == '[' || *s == '(') {
            char close = *s == '[' ? ']' : ')'; const char* e = strchr(s, close);
            bool keep = *s == '(' && strncasecmp(s + 1, "Disc", 4) == 0;
            if (!e) break;
            if (keep) { while (s <= e && j < n - 1) out[j++] = *s++; continue; }
            s = e + 1; continue;
        }
        out[j++] = *s++;
    }
    while (j > 0 && (out[j - 1] == ' ' || out[j - 1] == '-' || out[j - 1] == '_')) j--;
    out[j] = 0;
    for (int i = 0; out[i]; i++) if (out[i] == '_') out[i] = ' ';
    // "  " -> " "
    char* w = out; for (char* r = out; *r; r++) if (!(r[0] == ' ' && r[1] == ' ')) *w++ = *r; *w = 0;
}

// ------------------------------------------------------------------ biblioteca
// Endereço da capa no libretro-thumbnails ("" = não há).
static void capaUrl(int sys, const char* base, const DbEnt* e, char* cover, int n) {
    cover[0] = 0;
    const char* boxName = nullptr; char safe[256];
    if (e && e->boxart) boxName = (SYSTEMS[sys].flags & SF_ARCADE) ? e->title : e->key;
    else if (!dbFor(sys).n) { thumbSafe(base, safe, sizeof safe); boxName = safe; } // sem base: tenta o nome do arquivo
    if (boxName && SYSTEMS[sys].thumbRepo[0]) {
        char enc[600], safe2[256]; thumbSafe(boxName, safe2, sizeof safe2); urlEncode(safe2, enc, sizeof enc);
        // "master" na maioria dos repositórios (e no cache de capas já baixadas); o do Atari 8-bit usa "main"
        const char* branch = !strcmp(SYSTEMS[sys].thumbRepo, "Atari_-_8-bit_Family") ? "main" : "master";
        snprintf(cover, n, "https://raw.githubusercontent.com/libretro-thumbnails/%s/%s/Named_Boxarts/%s.png", SYSTEMS[sys].thumbRepo, branch, enc);
    }
}
// Item da Loja sem capa na lista: procura pelo nome do arquivo e depois pelo título, como nos jogos da biblioteca.
void lume_retro_capa(int sys, const char* file, const char* title, char* url, int n) {
    url[0] = 0; if (sys < 0 || sys >= NSYS) return;
    char base[256]; baseName(file ? file : "", base, sizeof base);
    const DbEnt* e = base[0] ? dbMatch(sys, base) : nullptr;
    if ((!e || !e->boxart) && title && *title) { const DbEnt* t = dbMatch(sys, title); if (t && t->boxart) e = t; }
    capaUrl(sys, base[0] ? base : title ? title : "", e, url, n);
}
static int addRom(int sys, const char* path, const char* fname, int sizeKB = -1) { // sizeKB < 0: lê do arquivo
    char base[256]; baseName(fname, base, sizeof base);
    struct stat st; int kb = sizeKB; if (kb < 0) { kb = 0; if (stat(path, &st) == 0) kb = (int)((st.st_size + 1023) / 1024); }
    const DbEnt* e = dbMatch(sys, base);
    char title[256], cover[700] = "";
    displayTitle(e ? e->title : base, title, sizeof title);
    if (!title[0]) snprintf(title, sizeof title, "%s", base);
    if (SYSTEMS[sys].core == K_NXENGINE || SYSTEMS[sys].core == K_TYRQUAKE) snprintf(title, sizeof title, "%s", SYSTEMS[sys].name);
    capaUrl(sys, base, e, cover, sizeof cover);
    char players[40] = "";
    if (e && e->players > 1) snprintf(players, sizeof players, "1 a %d jogadores", e->players);
    else if (e && e->players == 1) snprintf(players, sizeof players, "1 jogador");
    return lume_add_rom(sys, title, path, kb, cover, e ? e->genre : "", e ? e->dev : "", e ? e->year : 0, players, e ? e->summary : "");
}

static void rememberLocal(int sys, const char* fname);
// BIOS e arquivos de apoio dos fliperamas (MAME/FBNeo): ficam na pasta, mas não são jogos
static bool isArcadeBios(const char* file) {
    static const char* BIOS[] = {"neogeo", "pgm", "decocass", "cvs", "playch10", "skns", "stvbios", "konamigx", "nss", "isgsm", "neocdz",
        "ym2608", "bubsys", "namcoc69", "namcoc70", "namcoc75", "coleco", "msx", "spectrum", "channelf", "fdsbios", "ngp", "hiscore",
        "cchip", "qsound", "taitofx1", "megaplay", "megatech", "sys573", "naomi", "awbios", "hng64", 0};
    char b[64]; baseName(file, b, sizeof b); for (int i = 0; BIOS[i]; i++) if (!strcasecmp(b, BIOS[i])) return true; return false;
}
// Entra nas pastas dentro de pastas (Jogo/Jogo/Jogo.cue). O limite só existe para um atalho que aponta para si mesmo não travar a busca.
enum { PASTAS_MAX = 12 };
// add = false: só conta os jogos (cards do modo emulador), sem base de dados e sem lume_add_rom.
static int scanDir(int sys, const char* dir, int depth, bool add = true) {
    DIR* d = opendir(dir); if (!d) return 0;
    int found = 0;
    bool ps1 = (SYSTEMS[sys].flags & SF_CUE) != 0;
    // PS1: se a pasta tem .cue/.m3u/.chd/.pbp, os .bin dela são faixas (não aparecem sozinhos)
    bool hasCue = false;
    if (ps1) { struct dirent* x; while ((x = readdir(d)) != nullptr) { const char* e = extOf(x->d_name); if (!strcasecmp(e, "cue") || !strcasecmp(e, "m3u")) hasCue = true; } rewinddir(d); }
    struct dirent* ent;
    while ((ent = readdir(d)) != nullptr) {
        if (ent->d_name[0] == '.') continue;
        char path[512]; if (snprintf(path, sizeof path, "%s/%s", dir, ent->d_name) >= (int)sizeof path) continue;   // caminho cortado abriria outro arquivo
        struct stat st; if (stat(path, &st) != 0) continue;
        if (S_ISDIR(st.st_mode)) { if (depth < PASTAS_MAX) found += scanDir(sys, path, depth + 1, add); continue; }
        const char* e = extOf(ent->d_name);
        if (!extIn(e, SYSTEMS[sys].exts)) continue;
        if (ps1 && hasCue && (!strcasecmp(e, "bin") || !strcasecmp(e, "img"))) continue;
        if ((SYSTEMS[sys].flags & SF_ARCADE) && isArcadeBios(ent->d_name)) continue; // BIOS de fliperama não é jogo
        if (SYSTEMS[sys].core == K_TYRQUAKE && strcasecmp(ent->d_name, "pak0.pak")) continue;  // Quake: o jogo é o id1/pak0.pak
        if (!add) { found++; rememberLocal(sys, ent->d_name); continue; }
        if (addRom(sys, path, ent->d_name) >= 0) { found++; rememberLocal(sys, ent->d_name); }
    }
    closedir(d);
    return found;
}

static int padMain = -1, mainUser = -1;
static void (*presentFn)(void) = nullptr;

void lume_retro_setup(int padHandle, int userId, void (*present)(void)) { padMain = padHandle; mainUser = userId; presentFn = present; }

// ------------------------------------------------------------------ jogos na rede (servidor HTTP/HTTPS)
// /data/lume-retro/rede.txt (copiado pelo usuário por FTP; a senha fica só no PS4, nunca no PKG):
//     local   = http://192.168.2.50:8080/roms
//     externo = https://SEU-IP-FIXO:8443/roms
//     usuario = lume
//     senha   = ...
// Na rede de casa (mesma faixa de IP do "local") usa o endereço local; fora dela, o externo.
// O servidor (ex.: Caddy com file_server browse) lista as pastas nes/, snes/, ps1/... em JSON ou HTML.
#define NET_CFG   "/data/lume-retro/rede.txt"
#define NET_CACHE "/data/lume-retro/netcache"
static LumeNet netBase; static bool netBaseOk = false; static bool (*netInitFn)(void) = nullptr;
struct NetCfg { char local[300], ext[300], user[100], pass[100]; };
static NetCfg ncfg; static char netAuthHdr[400]; static char netChosen[300];
struct NetRom { int sys; char url[900]; char file[256]; long long size; };
struct NetList { NetRom* v; int n, cap; };
static NetList netCur, netNew;                       // lista em uso / sendo montada pela thread
static char netBiosNames[24][64]; static int nNetBios = 0, nNetBiosNew = 0; static char netBiosNew[24][64];
static char netArcadeDirCur[900], netArcadeDirNew[900];
static volatile int netState = 0;                    // 0 parado, 1 buscando, 2 lista nova pronta
static SDL_Thread* netThread = nullptr; static SDL_mutex* netMtx = nullptr;
static char netMsg[200] = "";
// nomes dos jogos locais (para não repetir o mesmo jogo que também está no servidor)
static char (*localNames)[96] = nullptr; static int nLocalNames = 0, capLocalNames = 0;

void lume_retro_set_net(const void* base, bool (*initFn)(void)) { netBase = *(const LumeNet*)base; netBaseOk = true; netInitFn = initFn; }

static void trimCopy(char* out, int n, const char* s, const char* e) {
    while (s < e && (*s == ' ' || *s == '\t')) s++;
    while (e > s && (e[-1] == ' ' || e[-1] == '\t' || e[-1] == '\r')) e--;
    int k = 0; while (s < e && k < n - 1) out[k++] = *s++; out[k] = 0;
}
static void stripSlash(char* s) { size_t n = strlen(s); while (n && s[n - 1] == '/') s[--n] = 0; }
static bool netLoadCfg() {
    memset(&ncfg, 0, sizeof ncfg);
    size_t len = 0; char* t = (char*)readAll(NET_CFG, &len, 64 * 1024); if (!t) return false;
    t = (char*)realloc(t, len + 1); t[len] = 0;
    for (char* line = t; line && *line;) {
        char* nl = strchr(line, '\n'); char* end = nl ? nl : line + strlen(line);
        char* eq = (char*)memchr(line, '=', end - line);
        if (eq && line[0] != '#') {
            char k[32], v[300]; trimCopy(k, sizeof k, line, eq); trimCopy(v, sizeof v, eq + 1, end);
            for (char* p = k; *p; p++) if (*p >= 'A' && *p <= 'Z') *p += 32;
            if (!strcmp(k, "local")) snprintf(ncfg.local, sizeof ncfg.local, "%s", v);
            else if (!strcmp(k, "externo") || !strcmp(k, "external")) snprintf(ncfg.ext, sizeof ncfg.ext, "%s", v);
            else if (!strcmp(k, "usuario") || !strcmp(k, "user")) snprintf(ncfg.user, sizeof ncfg.user, "%s", v);
            else if (!strcmp(k, "senha") || !strcmp(k, "password")) snprintf(ncfg.pass, sizeof ncfg.pass, "%s", v);
        }
        line = nl ? nl + 1 : nullptr;
    }
    free(t);
    stripSlash(ncfg.local); stripSlash(ncfg.ext);
    netAuthHdr[0] = 0;
    if (ncfg.user[0] || ncfg.pass[0]) { // Authorization: Basic base64(usuario:senha)
        char raw[220]; int rn = snprintf(raw, sizeof raw, "%s:%s", ncfg.user, ncfg.pass); if (rn > (int)sizeof raw - 1) rn = sizeof raw - 1;
        static const char* B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        char b64[320]; int k = 0;
        for (int i = 0; i < rn; i += 3) {
            uint32_t v = (uint32_t)(uint8_t)raw[i] << 16 | (i + 1 < rn ? (uint32_t)(uint8_t)raw[i + 1] << 8 : 0) | (i + 2 < rn ? (uint32_t)(uint8_t)raw[i + 2] : 0);
            b64[k++] = B[v >> 18 & 63]; b64[k++] = B[v >> 12 & 63]; b64[k++] = i + 1 < rn ? B[v >> 6 & 63] : '='; b64[k++] = i + 2 < rn ? B[v & 63] : '=';
        }
        b64[k] = 0; snprintf(netAuthHdr, sizeof netAuthHdr, "Authorization: Basic %s\r\n", b64);
    }
    return ncfg.local[0] || ncfg.ext[0];
}
// IP do PS4 na rede (sem mandar nada: "conecta" um socket UDP e lê o endereço de origem)
static uint32_t myIp() {
    int s = socket(AF_INET, SOCK_DGRAM, 0); if (s < 0) return 0;
    struct sockaddr_in a; memset(&a, 0, sizeof a); a.sin_family = AF_INET; a.sin_port = htons(53); inet_pton(AF_INET, "8.8.8.8", &a.sin_addr);
    uint32_t ip = 0;
    if (connect(s, (struct sockaddr*)&a, sizeof a) == 0) { struct sockaddr_in me; socklen_t l = sizeof me; if (getsockname(s, (struct sockaddr*)&me, &l) == 0) ip = ntohl(me.sin_addr.s_addr); }
    close(s); return ip;
}
static uint32_t hostIpOf(const char* url) {
    const char* p = strstr(url, "://"); p = p ? p + 3 : url;
    char h[128]; int k = 0; while (p[k] && p[k] != ':' && p[k] != '/' && k < 127) { h[k] = p[k]; k++; } h[k] = 0;
    struct in_addr a; if (inet_pton(AF_INET, h, &a) != 1) return 0; return ntohl(a.s_addr);
}
static const char* netPickBase() {
    if (ncfg.local[0] && ncfg.ext[0]) {
        uint32_t me = myIp(), lh = hostIpOf(ncfg.local);
        if (!lh || (me && (me & 0xFFFFFF00u) == (lh & 0xFFFFFF00u))) return ncfg.local; // em casa
        return ncfg.ext;
    }
    return ncfg.local[0] ? ncfg.local : ncfg.ext;
}

// GET para a memória (listas)
struct MemCtx { int timeoutMs; uint8_t* buf; size_t len, cap, max; int status; };   // timeoutMs PRIMEIRO (ver main.cpp)
static int memHeaders(void* u, int st, long long) { ((MemCtx*)u)->status = st; return 0; }
static int memData(void* u, const unsigned char* b, size_t n) {
    MemCtx& m = *(MemCtx*)u; if (m.len + n + 1 > m.max) return 1;
    if (m.len + n + 1 > m.cap) { size_t nc = m.cap ? m.cap * 2 : 65536; while (nc < m.len + n + 1) nc *= 2; uint8_t* nb = (uint8_t*)realloc(m.buf, nc); if (!nb) return 1; m.buf = nb; m.cap = nc; }
    memcpy(m.buf + m.len, b, n); m.len += n; m.buf[m.len] = 0; return 0;
}
static char* netGetText(const char* url, int* status, char* why, int whyLen) {
    MemCtx m; memset(&m, 0, sizeof m); m.timeoutMs = 6000; m.max = 16u << 20;
    LumeNet n = netBase; n.user = &m; n.onHeaders = memHeaders; n.onData = memData;
    char hdr[600]; snprintf(hdr, sizeof hdr, "%sAccept: application/json, text/html;q=0.9, */*;q=0.5\r\n", netAuthHdr); n.extraHeaders = hdr;
    int r = lume_https_get(url, &n, why, whyLen); *status = r;
    if (r < 200 || r >= 300 || !m.buf) { free(m.buf); return nullptr; }
    return (char*)m.buf;
}
static void urlEncodePath(const char* s, char* out, int n) { // codifica tudo menos "/" e não reservados
    static const char* hx = "0123456789ABCDEF"; int j = 0;
    for (; *s && j < n - 4; s++) { unsigned char c = (unsigned char)*s;
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || strchr("-_.~/", c)) out[j++] = (char)c;
        else { out[j++] = '%'; out[j++] = hx[c >> 4]; out[j++] = hx[c & 15]; } }
    out[j] = 0;
}
static int hexv(char c) { return c >= '0' && c <= '9' ? c - '0' : ((c | 32) >= 'a' && (c | 32) <= 'f' ? (c | 32) - 'a' + 10 : 0); }
static void urlDecode(const char* s, char* out, int n) {
    int j = 0; for (; *s && j < n - 1; s++) {
        if (*s == '%' && s[1] && s[2]) { out[j++] = (char)(hexv(s[1]) << 4 | hexv(s[2])); s += 2; }
        else if (*s == '+') out[j++] = ' '; else out[j++] = *s; }
    out[j] = 0;
}
struct DirEnt { char name[256]; long long size; bool dir; };
// Lista de um diretório: JSON do Caddy ([{"name":..,"size":..,"is_dir":..}]) ou HTML (href="...").
static int parseListing(const char* t, DirEnt* out, int max) {
    int n = 0; const char* p = t; while (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t') p++;
    if (*p == '[') {
        while (n < max && (p = strstr(p, "\"name\"")) != nullptr) {
            p = strchr(p + 6, ':'); if (!p) break; p = strchr(p, '"'); if (!p) break; p++;
            DirEnt& e = out[n]; int k = 0;
            while (*p && *p != '"' && k < 255) { if (*p == '\\' && p[1]) { p++; e.name[k++] = *p; } else e.name[k++] = *p; p++; }
            e.name[k] = 0;
            const char* objEnd = strchr(p, '}'); if (!objEnd) objEnd = p + strlen(p);
            const char* sz = strstr(p, "\"size\""); e.size = 0;
            if (sz && sz < objEnd) { const char* c = strchr(sz, ':'); if (c) e.size = strtoll(c + 1, nullptr, 10); }
            const char* d = strstr(p, "\"is_dir\""); e.dir = false;
            if (d && d < objEnd) { const char* c = strchr(d, ':'); if (c) { c++; while (*c == ' ') c++; e.dir = !strncmp(c, "true", 4); } }
            size_t L = strlen(e.name); if (L && e.name[L - 1] == '/') { e.name[L - 1] = 0; e.dir = true; }
            if (e.name[0] && strcmp(e.name, ".") && strcmp(e.name, "..")) n++;
            p = objEnd;
        }
        return n;
    }
    // HTML: <a href="...">
    while (n < max && (p = strstr(p, "href=\"")) != nullptr) {
        p += 6; const char* e = strchr(p, '"'); if (!e) break;
        char raw[512]; int k = 0; while (p < e && k < 511) raw[k++] = *p++; raw[k] = 0;
        if (raw[0] == '?' || raw[0] == '#' || raw[0] == '/' || strstr(raw, "://") || !strncmp(raw, "../", 3) || !strcmp(raw, "./")) continue;
        const char* r = raw; if (!strncmp(r, "./", 2)) r += 2;
        char seg[512]; snprintf(seg, sizeof seg, "%s", r); bool dir = false;
        size_t L = strlen(seg); if (L && seg[L - 1] == '/') { seg[--L] = 0; dir = true; }
        const char* slash = strrchr(seg, '/'); const char* nameEnc = slash ? slash + 1 : seg;
        DirEnt& d = out[n]; urlDecode(nameEnc, d.name, sizeof d.name); d.size = 0; d.dir = dir;
        bool dup = false; for (int i = 0; i < n; i++) if (!strcmp(out[i].name, d.name)) dup = true;
        if (d.name[0] && !dup) n++;
    }
    return n;
}
static void listPush(NetList& L, int sys, const char* url, const char* file, long long size) {
    if (L.n == L.cap) { L.cap = L.cap ? L.cap * 2 : 256; L.v = (NetRom*)realloc(L.v, sizeof(NetRom) * L.cap); }
    NetRom& r = L.v[L.n++]; r.sys = sys; snprintf(r.url, sizeof r.url, "%s", url); snprintf(r.file, sizeof r.file, "%s", file); r.size = size;
}
static int netListDir(int sys, const char* dirUrl, int depth, int* errors) {
    int st = 0; char why[200] = "";
    char* t = netGetText(dirUrl, &st, why, sizeof why);
    if (!t) {
        if (st == 401 || st == 403) { snprintf(netMsg, sizeof netMsg, "O servidor recusou o usuário/senha (HTTP %d)", st); (*errors) += 3; }
        else if (st != 404) { (*errors)++; if (why[0]) snprintf(netMsg, sizeof netMsg, "%s", why); }
        return 0;
    }
    DirEnt* ents = (DirEnt*)malloc(sizeof(DirEnt) * 4096); int n = parseListing(t, ents, 4096); free(t);
    bool ps1 = (SYSTEMS[sys].flags & SF_CUE) != 0, hasCue = false;
    if (ps1) for (int i = 0; i < n; i++) { const char* e = extOf(ents[i].name); if (!strcasecmp(e, "cue") || !strcasecmp(e, "m3u")) hasCue = true; }
    int found = 0;
    for (int i = 0; i < n; i++) {
        char enc[700], url[900]; urlEncodePath(ents[i].name, enc, sizeof enc);
        if (ents[i].dir) { if (depth < PASTAS_MAX && snprintf(url, sizeof url, "%s%s/", dirUrl, enc) < (int)sizeof url) { found += netListDir(sys, url, depth + 1, errors); } continue; }
        const char* e = extOf(ents[i].name);
        if (!extIn(e, SYSTEMS[sys].exts)) continue;
        if (ps1 && hasCue && (!strcasecmp(e, "bin") || !strcasecmp(e, "img"))) continue;
        if ((SYSTEMS[sys].flags & SF_ARCADE) && isArcadeBios(ents[i].name)) {
            if (nNetBiosNew < 24) snprintf(netBiosNew[nNetBiosNew++], 64, "%s", ents[i].name);
            snprintf(netArcadeDirNew, sizeof netArcadeDirNew, "%s", dirUrl);
            continue;
        }
        snprintf(url, sizeof url, "%s%s", dirUrl, enc);
        listPush(netNew, sys, url, ents[i].name, ents[i].size); found++;
    }
    free(ents);
    return found;
}
static int netScanBase(const char* base, int* errors) {
    int total = 0;
    // lista a raiz uma vez e entra só nas pastas que são de algum console (nomes do Batocera/RetroBat também)
    char root[600]; snprintf(root, sizeof root, "%s/", base);
    int st = 0; char why[200] = "";
    char* t = netGetText(root, &st, why, sizeof why);
    if (t) {
        DirEnt* ents = (DirEnt*)malloc(sizeof(DirEnt) * 1024); int n = parseListing(t, ents, 1024); free(t);
        int dirs = 0;
        for (int i = 0; i < n; i++) {
            if (!ents[i].dir) continue;
            int s = sysOfFolder(ents[i].name); if (s < 0 || (SYSTEMS[s].flags & SF_NOGAME)) continue;
            char enc[600], url[900]; urlEncodePath(ents[i].name, enc, sizeof enc); snprintf(url, sizeof url, "%s%s/", root, enc);
            total += netListDir(s, url, 0, errors); dirs++;
            if (*errors >= 3 && total == 0) break;
        }
        free(ents);
        if (dirs) return total;
    } else if (st == 401 || st == 403) { snprintf(netMsg, sizeof netMsg, "O servidor recusou o usuário/senha (HTTP %d)", st); *errors += 3; return 0; }
    // sem listagem da raiz: tenta as pastas principais uma a uma
    for (int s = 0; s < NSYS; s++) {
        if (!sysOn[s] || (SYSTEMS[s].flags & SF_NOGAME)) continue;
        char url[600]; snprintf(url, sizeof url, "%s/%s/", base, SYSTEMS[s].folder);
        total += netListDir(s, url, 0, errors);
        if (*errors >= 3 && total == 0) break; // servidor fora do ar ou senha errada: não insiste
    }
    return total;
}
static int netThreadMain(void*) {
    netNew.n = 0; nNetBiosNew = 0; netArcadeDirNew[0] = 0; netMsg[0] = 0;
    int total = 0;
    if (netInitFn && !netInitFn()) snprintf(netMsg, sizeof netMsg, "A rede do PS4 não iniciou");
    else {
        const char* base = netPickBase(); snprintf(netChosen, sizeof netChosen, "%s", base);
        printf("[retro] jogos na rede: usando %s\n", base);
        int errors = 0; total = netScanBase(base, &errors);
        if (total == 0 && errors && ncfg.local[0] && ncfg.ext[0]) { // o escolhido falhou: tenta o outro
            netNew.n = 0; nNetBiosNew = 0;
            base = base == ncfg.local ? ncfg.ext : ncfg.local; snprintf(netChosen, sizeof netChosen, "%s", base);
            printf("[retro] jogos na rede: tentando %s\n", base);
            errors = 0; total = netScanBase(base, &errors);
        }
    }
    printf("[retro] jogos na rede: %d encontrados (%s)\n", total, netMsg[0] ? netMsg : "ok");
    SDL_LockMutex(netMtx);
    NetList tmp = netCur; netCur = netNew; netNew = tmp; netNew.n = 0;
    nNetBios = nNetBiosNew; memcpy(netBiosNames, netBiosNew, sizeof netBiosNames); memcpy(netArcadeDirCur, netArcadeDirNew, sizeof netArcadeDirCur);
    if (total == 0 && !netMsg[0]) snprintf(netMsg, sizeof netMsg, "Nenhum jogo encontrado no servidor");
    SDL_UnlockMutex(netMtx);
    netState = 2;
    return 0;
}
int lume_retro_net_start(void) {
    if (!netBaseOk || netState == 1) return 0;
    if (!netLoadCfg()) return 0;              // sem rede.txt: recurso desligado
    if (!netMtx) netMtx = SDL_CreateMutex();
    if (netThread) { SDL_WaitThread(netThread, nullptr); netThread = nullptr; }
    netState = 1;
    netThread = SDL_CreateThread(netThreadMain, "lume-netlib", nullptr);
    if (!netThread) { netState = 0; return 0; }
    return 1;
}
int lume_retro_net_poll(char* msg, int msgLen) {
    if (netState != 2) return 0;
    netState = 0; if (msg) snprintf(msg, msgLen, "%s", netMsg);
    return 1;
}
int lume_retro_net_count(void) { return netCur.n; }
static void rememberLocal(int sys, const char* fname) {
    if (nLocalNames == capLocalNames) { capLocalNames = capLocalNames ? capLocalNames * 2 : 512; localNames = (char (*)[96])realloc(localNames, 96 * capLocalNames); }
    snprintf(localNames[nLocalNames++], 96, "%d|%s", sys, fname);
}
static bool isLocal(int sys, const char* fname) {
    char k[96]; snprintf(k, sizeof k, "%d|%s", sys, fname);
    for (int i = 0; i < nLocalNames; i++) if (!strcasecmp(localNames[i], k)) return true;
    return false;
}

static void setRomHint() {
    lume_set_rom_hint("Copie seus backups (por FTP ou pendrive) para /data/lume/roms/<console> ou lume/roms/<console> num pendrive. "
                      "Valem os nomes de pasta do Batocera e do RetroBat (nes, snes, megadrive, psx, mame, fbneo, pcengine, msx...). "
                      "Depois aperte Quadrado em Emuladores para atualizar.");
}

int lume_retro_scan_library(void) {
    char p[200];
    mkdirs(ROMS_DIR); mkdirs(BIOS_DIR); mkdirs(SAVE_DIR); mkdirs(STATE_DIR); mkdirs(TMP_DIR);
    registerSystems();
    for (int s = 0; s < NSYS; s++) if (sysOn[s] && !(SYSTEMS[s].flags & SF_NOGAME)) { snprintf(p, sizeof p, ROMS_DIR "/%s", SYSTEMS[s].folder); sceKernelMkdir(p, 0777); }
    int total = 0; nLocalNames = 0; int foundBy[LUME_SYS_MAX] = {0};
    // em cada raiz, toda pasta com nome de console conta (nes, famicom, megadrive, genesis, psx...)
    for (unsigned r = 0; r < sizeof ROOTS / sizeof ROOTS[0]; r++) {
        DIR* rd = opendir(ROOTS[r]); if (!rd) continue;
        static char names[200][64]; int nn = 0; struct dirent* x;
        while ((x = readdir(rd)) != nullptr && nn < 200) if (x->d_name[0] != '.') snprintf(names[nn++], 64, "%s", x->d_name);
        closedir(rd);
        for (int i = 0; i < nn; i++) {
            int s = sysOfFolder(names[i]); if (s < 0 || (SYSTEMS[s].flags & SF_NOGAME)) continue;
            snprintf(p, sizeof p, "%s/%s", ROOTS[r], names[i]);
            int n = scanDir(s, p, 0);
            if (n) printf("[retro] %s: %d jogos\n", p, n);
            total += n; foundBy[s] += n;
        }
    }
    // jogo gratuito que vem no PKG (Cave Story), quando o usuário não tem o seu
    for (int s = 0; s < NSYS; s++) if (sysOn[s] && (SYSTEMS[s].flags & SF_BUNDLED) && !foundBy[s]) {
        char pak[160]; snprintf(pak, sizeof pak, "/app0/assets/misc/%s.pak", SYSTEMS[s].folder); struct stat st;
        if (stat(pak, &st) != 0) continue;
        char path[80]; snprintf(path, sizeof path, "builtin:%s", SYSTEMS[s].folder);
        if (lume_add_rom(s, SYSTEMS[s].name, path, (int)(st.st_size / 1024), "", "Aventura / plataforma", "Studio Pixel", 2004, "1 jogador",
                         "Clássico independente de exploração e plataforma, gratuito (freeware) e em inglês. Vem junto com o Lume.") >= 0) total++;
    }
    // jogos que já vêm dentro do core
    for (int s = 0; s < NSYS; s++) if (sysOn[s] && (SYSTEMS[s].flags & SF_NOGAME)) {
        char path[80]; snprintf(path, sizeof path, "builtin:%s", SYSTEMS[s].folder);
        if (lume_add_rom(s, SYSTEMS[s].name, path, 0, "", "Ação", "", 0, "1 a 8 jogadores",
                         "Jogo de bombas em arena que já vem pronto dentro do Lume. Junte a família: cada controle do PS4 é um jogador.") >= 0) total++;
    }
    // jogos do servidor (última lista que a thread trouxe), menos os que já estão no PS4
    if (netMtx) {
        SDL_LockMutex(netMtx); int nn = 0;
        for (int i = 0; i < netCur.n; i++) {
            const NetRom& r = netCur.v[i]; if (isLocal(r.sys, r.file)) continue;
            if (addRom(r.sys, r.url, r.file, (int)((r.size + 1023) / 1024)) >= 0) nn++;
        }
        SDL_UnlockMutex(netMtx);
        if (nn) printf("[retro] %d jogos do servidor na biblioteca\n", nn);
        total += nn;
    }
    // libera as bases (os textos usados no catálogo já foram copiados)
    for (int s = 0; s < NSYS; s++) { free(dbs[s].text); free(dbs[s].e); dbs[s] = Db(); }
    setRomHint();
    return total;
}

// ------------------------------------------------------------------ biblioteca sob demanda (modo emulador)
// Na abertura o app só CONTA os jogos de cada console (cards "N jogos"): lê as pastas, sem base de dados e
// sem lume_add_rom. Os jogos de um console (itens, base assets/retrodb/<pasta>.tsv e capas) só entram
// quando a pessoa abre aquele console, e saem quando ela volta para os cards.

// Os nomes dos jogos locais só servem para não repetir jogos do servidor; sem a rede, saem da memória.
static void freeLocalNames() {
    if (netMtx) return;
    free(localNames); localNames = nullptr; nLocalNames = capLocalNames = 0;
}
// Cada pasta de console reconhecida em cada raiz (/data/lume/roms e pendrive): fn(sys, caminho).
// onlySys >= 0: só as pastas desse console (nes, famicom, nesh...).
template <typename F> static void forConsoleDirs(int onlySys, F fn) {
    char p[200];
    for (unsigned r = 0; r < sizeof ROOTS / sizeof ROOTS[0]; r++) {
        DIR* rd = opendir(ROOTS[r]); if (!rd) continue;
        static char names[200][64]; int nn = 0; struct dirent* x;
        while ((x = readdir(rd)) != nullptr && nn < 200) if (x->d_name[0] != '.') snprintf(names[nn++], 64, "%s", x->d_name);
        closedir(rd);
        for (int i = 0; i < nn; i++) {
            int s = sysOfFolder(names[i]); if (s < 0 || (SYSTEMS[s].flags & SF_NOGAME)) continue;
            if (onlySys >= 0 && s != onlySys) continue;
            snprintf(p, sizeof p, "%s/%s", ROOTS[r], names[i]);
            fn(s, (const char*)p);
        }
    }
}
// Jogos que não vêm de pasta: o gratuito do PKG (Cave Story, só se o usuário não tem o seu) e o que vem
// dentro do core (Mr.Boom). add = false: só conta.
static int builtinGames(int s, int foundLocal, bool add) {
    if (s < 0 || s >= NSYS || !sysOn[s]) return 0;
    char path[80]; snprintf(path, sizeof path, "builtin:%s", SYSTEMS[s].folder);
    if ((SYSTEMS[s].flags & SF_BUNDLED) && !foundLocal) {
        char pak[160]; snprintf(pak, sizeof pak, "/app0/assets/misc/%s.pak", SYSTEMS[s].folder); struct stat st;
        if (stat(pak, &st) != 0) return 0;
        if (!add) return 1;
        return lume_add_rom(s, SYSTEMS[s].name, path, (int)(st.st_size / 1024), "", "Aventura / plataforma", "Studio Pixel", 2004, "1 jogador",
                            "Clássico independente de exploração e plataforma, gratuito (freeware) e em inglês. Vem junto com o Lume.") >= 0 ? 1 : 0;
    }
    if (SYSTEMS[s].flags & SF_NOGAME) {
        if (!add) return 1;
        return lume_add_rom(s, SYSTEMS[s].name, path, 0, "", "Ação", "", 0, "1 a 8 jogadores",
                            "Jogo de bombas em arena que já vem pronto dentro do Lume. Junte a família: cada controle do PS4 é um jogador.") >= 0 ? 1 : 0;
    }
    return 0;
}

int lume_retro_count_library(int* counts) {
    char p[200];
    mkdirs(ROMS_DIR); mkdirs(BIOS_DIR); mkdirs(SAVE_DIR); mkdirs(STATE_DIR); mkdirs(TMP_DIR);
    registerSystems();
    for (int s = 0; s < NSYS; s++) if (sysOn[s] && !(SYSTEMS[s].flags & SF_NOGAME)) { snprintf(p, sizeof p, ROMS_DIR "/%s", SYSTEMS[s].folder); sceKernelMkdir(p, 0777); }
    int local[LUME_SYS_MAX] = {0};
    nLocalNames = 0;
    forConsoleDirs(-1, [&](int s, const char* dir) { local[s] += scanDir(s, dir, 0, false); });
    int total = 0;
    for (int s = 0; s < LUME_SYS_MAX; s++) {
        int n = s < NSYS ? local[s] + builtinGames(s, local[s], false) : 0;
        if (counts) counts[s] = n;
        total += n;
    }
    // jogos do servidor (última lista que a thread trouxe), menos os que já estão no PS4
    if (netMtx) {
        SDL_LockMutex(netMtx);
        for (int i = 0; i < netCur.n; i++) {
            const NetRom& r = netCur.v[i]; if (r.sys < 0 || r.sys >= NSYS || isLocal(r.sys, r.file)) continue;
            if (counts) counts[r.sys]++;
            total++;
        }
        SDL_UnlockMutex(netMtx);
    }
    setRomHint();
    freeLocalNames();
    printf("[retro] contagem da biblioteca: %d jogos\n", total);
    return total;
}

int lume_retro_scan_system(int sys) {
    registerSystems();
    if (sys < 0 || sys >= NSYS || !sysOn[sys]) return 0;
    uint32_t t0 = SDL_GetTicks();
    nLocalNames = 0;
    int local = 0;
    forConsoleDirs(sys, [&](int s, const char* dir) {
        int n = scanDir(s, dir, 0, true);
        if (n) printf("[retro] %s: %d jogos\n", dir, n);
        local += n;
    });
    int total = local + builtinGames(sys, local, true);
    if (netMtx) { // jogos do servidor deste console, menos os que já estão no PS4
        SDL_LockMutex(netMtx); int nn = 0;
        for (int i = 0; i < netCur.n; i++) {
            const NetRom& r = netCur.v[i]; if (r.sys != sys || isLocal(r.sys, r.file)) continue;
            if (addRom(r.sys, r.url, r.file, (int)((r.size + 1023) / 1024)) >= 0) nn++;
        }
        SDL_UnlockMutex(netMtx);
        total += nn;
    }
    // a base deste console sai da memória (os textos usados já foram copiados para o catálogo)
    free(dbs[sys].text); free(dbs[sys].e); dbs[sys] = Db();
    freeLocalNames();
    printf("[retro] %s: %d jogos carregados em %u ms\n", SYSTEMS[sys].folder, total, (unsigned)(SDL_GetTicks() - t0));
    return total;
}

// ------------------------------------------------------------------ jogo que vem no PKG (assets/misc/<pasta>.pak)
// Extrai uma vez para dir (formato de tools/retro/pack-cavestory.mjs). true = pronto.
static bool bundleExtract(const char* pak, const char* dir, const char* mustHave) {
    char chk[400]; snprintf(chk, sizeof chk, "%s/%s", dir, mustHave); struct stat st;
    if (stat(chk, &st) == 0 && st.st_size > 0) return true;
    size_t len = 0; uint8_t* b = readAll(pak, &len, 64u << 20); if (!b) return false;
    bool ok = len > 8 && !memcmp(b, "LUMEPAK1", 8); size_t o = 8; int n = 0;
    while (ok && o + 2 <= len) {
        unsigned nl = b[o] | (b[o + 1] << 8); o += 2; if (o + nl + 4 > len || nl >= 300) { ok = false; break; }
        char name[300]; memcpy(name, b + o, nl); name[nl] = 0; o += nl;
        uint32_t sz = (uint32_t)b[o] | ((uint32_t)b[o + 1] << 8) | ((uint32_t)b[o + 2] << 16) | ((uint32_t)b[o + 3] << 24); o += 4;
        if (o + sz > len || strstr(name, "..")) { ok = false; break; }
        char out[700]; snprintf(out, sizeof out, "%s/%s", dir, name);
        char* sl = strrchr(out, '/'); if (sl) { *sl = 0; mkdirs(out); *sl = '/'; }
        if (!writeAll(out, b + o, sz)) { ok = false; break; }
        o += sz; n++;
    }
    free(b);
    printf("[retro] %s: %d arquivos extraídos em %s%s\n", pak, n, dir, ok ? "" : " (com erro)");
    return ok && stat(chk, &st) == 0;
}

// ------------------------------------------------------------------ zip (só o primeiro arquivo que serve)
static uint16_t rd16(const uint8_t* p) { return (uint16_t)(p[0] | (p[1] << 8)); }
static uint32_t rd32(const uint8_t* p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }
static uint8_t* unzipFirst(const uint8_t* z, size_t n, const char* exts, size_t* outLen, char* outName, int nameLen) {
    if (n < 22) return nullptr;
    size_t eocd = 0; bool found = false;
    for (size_t i = n - 22 + 1; i-- > 0 && n - i <= 65557;) if (rd32(z + i) == 0x06054b50) { eocd = i; found = true; break; }
    if (!found) return nullptr;
    uint32_t count = rd16(z + eocd + 10), cd = rd32(z + eocd + 16);
    size_t p = cd;
    for (uint32_t k = 0; k < count && p + 46 <= n; k++) {
        if (rd32(z + p) != 0x02014b50) break;
        uint16_t method = rd16(z + p + 10); uint32_t csize = rd32(z + p + 20), usize = rd32(z + p + 24);
        uint16_t fnl = rd16(z + p + 28), exl = rd16(z + p + 30), cml = rd16(z + p + 32); uint32_t lho = rd32(z + p + 42);
        char name[256]; int l = fnl < 255 ? fnl : 255; memcpy(name, z + p + 46, l); name[l] = 0;
        p += 46 + fnl + exl + cml;
        if (!l || name[l - 1] == '/' || !extIn(extOf(name), exts)) continue;
        if (lho + 30 > n || rd32(z + lho) != 0x04034b50) return nullptr;
        size_t data = lho + 30 + rd16(z + lho + 26) + rd16(z + lho + 28);
        if (data + csize > n) return nullptr;
        const char* slash = strrchr(name, '/'); snprintf(outName, nameLen, "%s", slash ? slash + 1 : name);
        if (method == 0) { uint8_t* b = (uint8_t*)malloc(csize ? csize : 1); memcpy(b, z + data, csize); *outLen = csize; return b; }
        if (method == 8) { int ol = 0; char* b = stbi_zlib_decode_noheader_malloc((const char*)z + data, (int)csize, &ol); if (!b || (uint32_t)ol != usize) { free(b); return nullptr; } *outLen = (size_t)ol; return (uint8_t*)b; }
        return nullptr;
    }
    return nullptr;
}

// ------------------------------------------------------------------ estado da sessão de jogo
static const CoreApi* C = nullptr;
static int curSys = -1;
static retro_system_av_info av;
static retro_pixel_format pixfmt = RETRO_PIXEL_FORMAT_0RGB1555;
static unsigned rotation = 0;
static uint32_t* lut16 = nullptr; static int lutFmt = -1;
static int lastDx = -1, lastDy = -1, lastDw = -1, lastDh = -1;
static bool frameReady = false, wantExit = false;
static char osdText[120]; static uint32_t osdUntil = 0;
static char savePath[400], sysDir[200], saveDir[260];
static char stateBase[400]; static int stateSlot = 1;   // 2.4.8: espaços de estado (lume_estados.h); espaço 1 = <jogo>.state
static retro_disk_control_callback diskCb; static bool hasDisk = false;

// Opções dos cores (SET_VARIABLES: "Descrição; valor1|valor2|..."). O usuário muda pelo menu de pausa
// ("Opções do emulador"); a escolha fica salva por core em /data/lume-retro/opts/<core>.txt.
#define OPTS_DIR "/data/lume-retro/opts"
struct Opt { char key[96]; char desc[96]; char choices[600]; char value[96]; };
static Opt opts[256]; static int nOpts = 0; static bool optsUpdated = false, optsChanged = false;
static char optsFile[200];
static char introFixo[96];   // abertura do console com que este jogo abriu: trocar no meio reiniciaria o Mega Drive
static const struct { const char* key; const char* value; } OPT_OVERRIDE[] = { // padrões do Lume
    {"mame2003-plus_skip_disclaimer", "enabled"},
    {"mame2003-plus_skip_warnings", "enabled"},
    {"gambatte_gb_colorization", "auto"},
    // mais leves / em compasso com a TV de 60 Hz (o PS4 tem CPU de 1,6 GHz)
    {"wswan_60hz_mode", "enabled"}, {"handy_refresh_rate", "60"}, {"handy_rot", "Auto"},
    {"fbneo-allow-depth-32", "disabled"}, {"fbneo-sample-interpolation", "disabled"}, {"fbneo-fm-interpolation", "disabled"},
    {"neocd_cdspeedhack", "On"}, {"pokemini_video_scale", "1x"}, {"pokemini_lcdfilter", "none"},
    {"atari800_resolution", "336x240"}, {"vecx_res_multi", "1"}, {"tyrquake_renderer", "software"}, {"fuse_fast_load", "enabled"}, {"81_fast_load", "enabled"},
    // PS1 (2.2.0): recompilador (se o PS4 deixar, ver jitAvailable), imagem em thread própria
    // (2.2.1: o SPU voltou para a thread do emulador — "Threaded SPU" engasgava o som; com o
    // recompilador sobra CPU para ele)
    // (ligados à força: "auto" depende da contagem de núcleos, que o PS4 pode não informar) e leitura
    // antecipada do CD para não travar em CHD/BIN.
    {"pcsx_rearmed_drc", "enabled"}, {"pcsx_rearmed_gpu_thread_rendering", "enabled"}, {"pcsx_rearmed_spu_thread", "disabled"},
    {"pcsx_rearmed_cd_readahead", "64"}, {"pcsx_rearmed_spu_interpolation", "simple"},
    // 2.2.0 (revisão das opções de todos os cores): o resto já vem no modo mais rápido por padrão
    {"gambatte_audio_resampler", "cc"},                 // GB/GBC: o reamostrador "sinc" é a parte mais cara do som
    {"mame2003-plus_vector_resolution", "640x480"},     // vetoriais: a tela é escalada para 1080p de qualquer jeito
    {"fbneo-samplerate", "44100"},                      // menos trabalho de som (o Lume reamostra para 48 kHz)
    {nullptr, nullptr}};
// ---- JIT (código gerado na hora, usado pelo recompilador do PS1)
// O PS4 com GoldHEN costuma permitir memória que é ao mesmo tempo gravável e executável; sem isso o
// recompilador derrubaria o app. Antes de abrir o PS1, um teste de 6 bytes confirma. Se o app cair NO
// teste, o arquivo fica "testando" e a próxima abertura já sabe que não dá (usa o interpretador).
// Proteção extra: enquanto um jogo de PS1 roda com o recompilador existe JIT_SESSION; se o app cair
// (ex.: algo do recompilador que não funciona neste PS4), na próxima vez o PS1 usa o interpretador.
// Para testar de novo, apague /data/lume-retro/jit.txt.
#define JIT_FILE "/data/lume-retro/jit.txt"
#define JIT_SESSION "/data/lume-retro/jit-jogando.txt"
static int jitState = -1; // -1 não testado, 0 não dá, 1 funciona
static bool jitSession = false;
static bool jitAvailable() {
#ifdef LUME_LINUX
    return true;   // no PC sempre dá; e desligar no botão com um jogo aberto não é falha do recompilador
#endif
    if (jitState >= 0) return jitState == 1;
    { FILE* s = fopen(JIT_SESSION, "rb");
      if (s) { fclose(s); remove(JIT_SESSION); FILE* f = fopen(JIT_FILE, "wb"); if (f) { fputs("falhou (o app fechou durante um jogo de PS1)\n", f); fclose(f); } } }
    char prev[64] = ""; { FILE* f = fopen(JIT_FILE, "rb"); if (f) { size_t n = fread(prev, 1, sizeof prev - 1, f); prev[n] = 0; fclose(f); } }
    char want[64]; snprintf(want, sizeof want, "ok %s", LUME_VERSION_STR);
    auto mark = [](const char* s) { FILE* f = fopen(JIT_FILE, "wb"); if (f) { fputs(s, f); fputs("\n", f); fflush(f); fclose(f); } };
    if (!strncmp(prev, "testando", 8) || !strncmp(prev, "falhou", 6)) { // caiu no teste (ou já falhou): interpretador
        if (strncmp(prev, "falhou", 6)) mark("falhou");
        printf("[retro] JIT: indisponivel (%s)\n", prev); jitState = 0; return false;
    }
    if (!strncmp(prev, want, strlen(want))) { jitState = 1; printf("[retro] JIT: ok (teste anterior)\n"); return true; }
    mark("testando");
    void* m = mmap(nullptr, 4096, PROT_READ | PROT_WRITE | PROT_EXEC, MAP_PRIVATE | MAP_ANON, -1, 0);
    if (m == MAP_FAILED || !m) { mark("falhou"); printf("[retro] JIT: mmap RWX recusado\n"); jitState = 0; return false; }
    static const uint8_t code[] = {0xB8, 0x2A, 0x00, 0x00, 0x00, 0xC3}; // mov eax, 42 ; ret
    memcpy(m, code, sizeof code);
    int r = ((int (*)(void))m)();
    munmap(m, 4096);
    jitState = r == 42 ? 1 : 0; mark(jitState ? want : "falhou");
    printf("[retro] JIT: %s\n", jitState ? "funciona" : "resposta errada");
    return jitState == 1;
}
static int optChoiceCount(const Opt& o) { if (!o.choices[0]) return 0; int n = 1; for (const char* p = o.choices; *p; p++) if (*p == '|') n++; return n; }
static void optChoice(const Opt& o, int i, char* out, int n) {
    const char* p = o.choices; while (i-- > 0 && p) { p = strchr(p, '|'); if (p) p++; }
    int k = 0; if (p) while (p[k] && p[k] != '|' && k < n - 1) { out[k] = p[k]; k++; } out[k] = 0;
}
static int optIndex(const Opt& o) { int n = optChoiceCount(o); char c[96]; for (int i = 0; i < n; i++) { optChoice(o, i, c, sizeof c); if (!strcmp(c, o.value)) return i; } return 0; }
static void optsSave() {
    if (!optsChanged || !optsFile[0]) return;
    char buf[16384]; int n = 0;
    for (int i = 0; i < nOpts && n < (int)sizeof buf - 200; i++) n += snprintf(buf + n, sizeof buf - n, "%s=%s\n", opts[i].key, opts[i].value);
    sceKernelMkdir(OPTS_DIR, 0777);
    if (lume_gravar_seguro(optsFile, buf, n)) optsChanged = false;
}
static void setVariables(const retro_variable* v) {
    nOpts = 0;
    for (; v && v->key && nOpts < 256; v++) {
        Opt& o = opts[nOpts++]; snprintf(o.key, sizeof o.key, "%s", v->key);
        o.desc[0] = o.choices[0] = o.value[0] = 0;
        const char* semi = v->value ? strchr(v->value, ';') : nullptr;
        if (v->value) { int k = 0; const char* d = v->value; while (*d && d != semi && k < 95) o.desc[k++] = *d++; o.desc[k] = 0; }
        if (semi) { semi++; while (*semi == ' ') semi++; snprintf(o.choices, sizeof o.choices, "%s", semi); optChoice(o, 0, o.value, sizeof o.value); }
        for (int i = 0; OPT_OVERRIDE[i].key; i++) if (!strcmp(OPT_OVERRIDE[i].key, o.key)) { // só se o valor existir neste core
            int n = optChoiceCount(o); char c[96];
            for (int k = 0; k < n; k++) { optChoice(o, k, c, sizeof c); if (!strcmp(c, OPT_OVERRIDE[i].value)) snprintf(o.value, sizeof o.value, "%s", c); }
        }
    }
    for (int i = 0; i < nOpts; i++) if (const char* p = lume_console_opcao(SYSTEMS[curSys].folder, opts[i].key, BIOS_DIR)) snprintf(opts[i].value, sizeof opts[i].value, "%s", p);
    if (const LumeAbertura* a = lume_abertura(SYSTEMS[curSys].folder)) for (int i = 0; i < nOpts; i++) if (!strcmp(opts[i].key, a->chave)) snprintf(opts[i].value, sizeof opts[i].value, "%s", a->liga);
    // escolhas salvas do usuário
    size_t len = 0; char* t = (char*)readAll(optsFile, &len, 1 << 20);
    if (t) {
        t = (char*)realloc(t, len + 1); t[len] = 0;
        for (char* line = strtok(t, "\n"); line; line = strtok(nullptr, "\n")) {
            char* eq = strchr(line, '='); if (!eq) continue; *eq = 0; char* val = eq + 1; char* cr = strchr(val, '\r'); if (cr) *cr = 0;
            for (int i = 0; i < nOpts; i++) if (!strcmp(opts[i].key, line)) {
                int n = optChoiceCount(opts[i]); char c[96];
                for (int k = 0; k < n; k++) { optChoice(opts[i], k, c, sizeof c); if (!strcmp(c, val)) snprintf(opts[i].value, sizeof opts[i].value, "%s", val); }
            }
        }
        free(t);
    }
}

// adaptador de vários jogadores (ver mtapApply, na seção dos controles, e lume_jogadores.h)
static int mtapKind = MT_NONE, mtapPorts = 4;
static int mtapMode = 0;              // 0 desligado; os outros estão em LUME_JOG_MODOS
static bool mtapUserSet = false;      // o usuário escolheu no menu: não liga sozinho
static retro_audio_buffer_status_callback_t audioStatusCb = nullptr; // RETRO_ENVIRONMENT_SET_AUDIO_BUFFER_STATUS_CALLBACK
static bool coreFaltaBios = false;   // o core avisou que falta a BIOS (zera a cada jogo)
static void coreLog(enum retro_log_level level, const char* fmt, ...) {
    if (level < RETRO_LOG_WARN) return;
    char b[512]; va_list ap; va_start(ap, fmt); vsnprintf(b, sizeof b, fmt, ap); va_end(ap);
    printf("[core] %s", b);
    if (lume_log_falta_bios(b)) coreFaltaBios = true;   // vale só se o jogo não abrir (ver lume_msg_falha)
}

static void buildLut(int fmt) {
    if (lutFmt == fmt) return;
    if (!lut16) lut16 = (uint32_t*)malloc(65536 * 4);
    for (uint32_t p = 0; p < 65536; p++) {
        uint32_t r, g, b;
        if (fmt == RETRO_PIXEL_FORMAT_RGB565) { r = (p >> 11) & 31; g = (p >> 5) & 63; b = p & 31; r = (r << 3) | (r >> 2); g = (g << 2) | (g >> 4); b = (b << 3) | (b >> 2); }
        else { r = (p >> 10) & 31; g = (p >> 5) & 31; b = p & 31; r = (r << 3) | (r >> 2); g = (g << 3) | (g >> 2); b = (b << 3) | (b >> 2); }
        lut16[p] = 0xFF000000u | (r << 16) | (g << 8) | b;
    }
    lutFmt = fmt;
}

static double emuFps = 60.0;                  // quadros por segundo do console (o core pode mudar no meio do jogo)
static volatile bool emuLockstep = true;      // ver "Compasso", em emuThreadMain
static retro_time_t RETRO_CALLCONV relogioUsec() { uint64_t f = SDL_GetPerformanceFrequency(), c = SDL_GetPerformanceCounter(); return (retro_time_t)(c / f * 1000000u + c % f * 1000000u / f); }
static bool environment(unsigned cmd, void* data) {
    int semDados = lume_ambiente_sem_dados(cmd, data);
    if (semDados >= 0) { static unsigned ultimo = 0; if (cmd != ultimo) { ultimo = cmd; printf("[retro] o emulador chamou %u sem dados\n", cmd & 0xFFFF); } return semDados != 0; }
    switch (cmd) {
        case RETRO_ENVIRONMENT_GET_CAN_DUPE: *(bool*)data = true; return true;
        case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: {
            retro_pixel_format f = *(const retro_pixel_format*)data;
            if (f != RETRO_PIXEL_FORMAT_0RGB1555 && f != RETRO_PIXEL_FORMAT_RGB565 && f != RETRO_PIXEL_FORMAT_XRGB8888) return false;
            pixfmt = f; if (f != RETRO_PIXEL_FORMAT_XRGB8888) buildLut(f); return true;
        }
        case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY: *(const char**)data = sysDir; return true;
        case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY: *(const char**)data = saveDir; return true;
        case RETRO_ENVIRONMENT_GET_PERF_INTERFACE: return lume_perf_preencher((retro_perf_callback*)data, relogioUsec);
        case RETRO_ENVIRONMENT_GET_LOG_INTERFACE: ((retro_log_callback*)data)->log = coreLog; return true;
        case RETRO_ENVIRONMENT_SET_VARIABLES: setVariables((const retro_variable*)data); return true;
        case RETRO_ENVIRONMENT_GET_VARIABLE: {
            retro_variable* v = (retro_variable*)data; v->value = nullptr; if (!v->key) return false;
            if (!strcmp(v->key, "pcsx_rearmed_drc") && !jitAvailable()) { v->value = "disabled"; return true; } // sem JIT no PS4
            if (const char* j = lume_jog_opcao(mtapKind, mtapMode, v->key)) { v->value = j; return true; } // adaptador escolhido em "Jogadores"
            if (const char* a = lume_abertura_forca(SYSTEMS[curSys].folder, v->key, BIOS_DIR)) { v->value = a; return true; } // abertura sem a BIOS: o jogo abre direto
            for (int i = 0; i < nOpts; i++) if (!strcmp(opts[i].key, v->key)) {
                const LumeAbertura* a = lume_abertura(SYSTEMS[curSys].folder);
                if (a && !strcmp(a->chave, v->key)) { if (!introFixo[0]) snprintf(introFixo, sizeof introFixo, "%s", opts[i].value); v->value = introFixo; }
                else v->value = opts[i].value;
                return true;
            }
            for (int i = 0; OPT_OVERRIDE[i].key; i++) if (!strcmp(OPT_OVERRIDE[i].key, v->key)) { v->value = OPT_OVERRIDE[i].value; return true; }
            return false;
        }
        case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE: *(bool*)data = optsUpdated; optsUpdated = false; return true;
        case RETRO_ENVIRONMENT_GET_CORE_OPTIONS_VERSION: *(unsigned*)data = 0; return true;
        case RETRO_ENVIRONMENT_GET_INPUT_BITMASKS: return true;
        case RETRO_ENVIRONMENT_SET_GEOMETRY: { const retro_game_geometry* g = (const retro_game_geometry*)data; av.geometry.base_width = g->base_width; av.geometry.base_height = g->base_height; av.geometry.aspect_ratio = g->aspect_ratio; lastDw = -1; return true; }
        case RETRO_ENVIRONMENT_SET_SYSTEM_AV_INFO: {
            av = *(const retro_system_av_info*)data; lastDw = -1;
            // o console mudou de modo de tela (ex.: Amiga): o ritmo acompanha; fora de ~60 Hz não dá para seguir a TV
            if (av.timing.fps > 1 && av.timing.fps != emuFps) {
                emuFps = av.timing.fps; if (emuFps <= 55.0 || emuFps >= 65.0) emuLockstep = false;
                printf("[retro] o console mudou para %.3f fps\n", emuFps);
            }
            return true;
        }
        case RETRO_ENVIRONMENT_SET_ROTATION: rotation = *(const unsigned*)data & 3; lastDw = -1; return true;
        case RETRO_ENVIRONMENT_SET_MESSAGE: { const retro_message* m = (const retro_message*)data; if (m && m->msg) { snprintf(osdText, sizeof osdText, "%s", m->msg); osdUntil = SDL_GetTicks() + 2500; } return true; }
        case RETRO_ENVIRONMENT_GET_LANGUAGE: *(unsigned*)data = RETRO_LANGUAGE_PORTUGUESE_BRAZIL; return true;
        case RETRO_ENVIRONMENT_SHUTDOWN: wantExit = true; return true;
#ifdef LUME_LINUX
        // placa de vídeo (OpenGL ES): o quadro é lido de volta e segue como XRGB8888 (lume_linux_gl.h)
        case RETRO_ENVIRONMENT_GET_PREFERRED_HW_RENDER: *(unsigned*)data = RETRO_HW_CONTEXT_OPENGLES3; return true;
        case RETRO_ENVIRONMENT_SET_HW_RENDER: return lume_gl_aceitar((retro_hw_render_callback*)data) != 0;
#endif
        case RETRO_ENVIRONMENT_GET_USERNAME: *(const char**)data = "Lume"; return true;
        case RETRO_ENVIRONMENT_GET_AUDIO_VIDEO_ENABLE: *(int*)data = 3; return true;
        case RETRO_ENVIRONMENT_SET_AUDIO_BUFFER_STATUS_CALLBACK: { const retro_audio_buffer_status_callback* cb = (const retro_audio_buffer_status_callback*)data; audioStatusCb = cb ? cb->callback : nullptr; return true; }
        case RETRO_ENVIRONMENT_SET_DISK_CONTROL_INTERFACE: diskCb = *(const retro_disk_control_callback*)data; hasDisk = true; return true;
        case RETRO_ENVIRONMENT_SET_INPUT_DESCRIPTORS: case RETRO_ENVIRONMENT_SET_CONTROLLER_INFO: case RETRO_ENVIRONMENT_SET_SUBSYSTEM_INFO:
        case RETRO_ENVIRONMENT_SET_MEMORY_MAPS: case RETRO_ENVIRONMENT_SET_SUPPORT_ACHIEVEMENTS: case RETRO_ENVIRONMENT_SET_SERIALIZATION_QUIRKS:
        case RETRO_ENVIRONMENT_SET_PERFORMANCE_LEVEL: case RETRO_ENVIRONMENT_SET_SUPPORT_NO_GAME: case RETRO_ENVIRONMENT_SET_CORE_OPTIONS_DISPLAY:
        case RETRO_ENVIRONMENT_SET_CONTENT_INFO_OVERRIDE: case RETRO_ENVIRONMENT_SET_MINIMUM_AUDIO_LATENCY:
            return true;
        default: return false;
    }
}

// ------------------------------------------------------------------ vídeo
// 2.2.0 — o emulador não escala mais:
// 1) videoRefresh (thread do emulador) só converte o quadro do core para ARGB num dos 3 buffers
//    pequenos `cv` (já girado, para fliperama vertical) e o publica (ver emuThreadMain);
// 2) a thread principal escala o quadro publicado DIRETO na memória da tela (SDL window surface),
//    dividindo as linhas com 2 threads auxiliares (scalePool). Antes a escala para 1920x1080 rodava
//    na thread do emulador, sozinha, e comia boa parte dos 16 ms de cada quadro; também havia uma
//    cópia extra de 8 MB por quadro (buffer próprio -> tela).
// O menu de pausa usa o mesmo scaleTo para o framebuffer da interface (redesenha o último quadro na
// hora quando o usuário muda tamanho, suavização ou TV antiga).
struct ConvBuf { uint32_t* px; size_t cap; unsigned w, h; float aspect; };
static ConvBuf cv[3];
static int cvRender = 0, cvReady = -1, cvShown = -1;   // índices: escrevendo / pronto / na tela
static int lastMode = -1;
static SDL_Window* gameWin = nullptr;
static bool skipVideo = false;                 // frameskip: o jogo roda, mas este quadro não é convertido
static uint64_t perfVideo = 0, perfScale = 0;  // tempo gasto convertendo (emulador) e escalando (principal)
static int clearMask = 0xFF;                   // bit por destino que ainda precisa limpar as bordas
void lume_retro_set_window(void* sdlWindow) { gameWin = (SDL_Window*)sdlWindow; }
static inline uint32_t lerp32(uint32_t a, uint32_t b, uint32_t w) { // w: 0..256
    uint32_t iw = 256 - w;
    uint32_t rb = (((a & 0xFF00FFu) * iw + (b & 0xFF00FFu) * w) >> 8) & 0xFF00FFu;
    uint32_t g = (((a & 0x00FF00u) * iw + (b & 0x00FF00u) * w) >> 8) & 0x00FF00u;
    return 0xFF000000u | rb | g;
}
static inline uint32_t darken(uint32_t p, int level) { // scanlines: 1 = 75%, 2 = 50%
    return level == 1 ? (p - ((p >> 2) & 0x3F3F3Fu)) | 0xFF000000u : ((p >> 1) & 0x7F7F7Fu) | 0xFF000000u;
}
// Posição (×256) na imagem do jogo para o pixel d da tela, na interpolação bilinear.
// sharp = "Nítida suave" (sharp-bilinear do RetroArch): dentro de cada pixel do jogo a cor fica sólida e
// só na faixa de transição (largura 1/escala inteira) as cores se misturam — tela cheia sem tremido ao
// rolar e sem borrar.
static int srcPos256(int d, int dsize, int ssize, bool sharp) {
    double texel = (d + 0.5) * ssize / dsize, pos;
    if (sharp) {
        double pre = (double)(dsize / ssize); if (pre < 1) pre = 1;
        double fl = (double)(long long)texel, s = texel - fl, rr = 0.5 - 0.5 / pre, cd = s - 0.5;
        double cl = cd < -rr ? -rr : (cd > rr ? rr : cd);
        pos = fl + (cd - cl) * pre;   // centro do pixel = fl; perto da borda, mistura com o vizinho
    } else pos = texel - 0.5;
    if (pos < 0) pos = 0;
    return (int)(pos * 256.0);
}
// Um quadro a escalar: fonte (cw x ch) -> retângulo (dx, dy, dw, dh) do destino. As tabelas de colunas
// (xmap / x0 x1 wx) e de linhas (ymap / y0w) são montadas uma vez por mudança de tamanho, na principal;
// as threads auxiliares só leem.
struct ScaleJob { const uint32_t* src; int cw, ch, dx, dy, dw, dh; uint32_t* fb; int fs; int smooth, scan; };
static ScaleJob sj;
static int xmap[FB_MAX_W], sx0[FB_MAX_W], sx1[FB_MAX_W]; static uint16_t swx[FB_MAX_W];
static int ymap[FB_H], sy0[FB_H]; static uint16_t swy[FB_H]; static uint8_t ydark[FB_H];
static int mapDw = -1, mapDh = -1, mapCw = -1, mapCh = -1, mapSmooth = -1, mapScan = -1;
static void scaleMaps(const ScaleJob& j) {
    if (mapDw == j.dw && mapDh == j.dh && mapCw == j.cw && mapCh == j.ch && mapSmooth == j.smooth && mapScan == j.scan) return;
    bool sharp = j.smooth == 2;
    for (int x = 0; x < j.dw; x++) {
        xmap[x] = (int)((long long)x * j.cw / j.dw);
        int fx = srcPos256(x, j.dw, j.cw, sharp), ix = fx >> 8;
        sx0[x] = ix < j.cw - 1 ? ix : j.cw - 1; sx1[x] = ix + 1 < j.cw ? ix + 1 : j.cw - 1; swx[x] = (uint16_t)(fx & 255);
    }
    for (int y = 0; y < j.dh; y++) {
        long long fy = (long long)y * j.ch * 256 / j.dh;
        ymap[y] = (int)(fy >> 8); ydark[y] = (uint8_t)(j.scan && (fy & 255) >= 160);
        int f = srcPos256(y, j.dh, j.ch, sharp), iy = f >> 8;
        sy0[y] = iy < j.ch - 1 ? iy : j.ch - 1; swy[y] = (uint16_t)(f & 255);
    }
    mapDw = j.dw; mapDh = j.dh; mapCw = j.cw; mapCh = j.ch; mapSmooth = j.smooth; mapScan = j.scan;
}
// Escala as linhas [y0, y1) do retângulo. line/h0/h1: rascunho de FB_W pixels de quem chama.
static void scaleRows(const ScaleJob& j, int y0, int y1, uint32_t* line, uint32_t* h0, uint32_t* h1) {
    const int dw = j.dw, cw = j.cw, ch = j.ch;
    if (!j.smooth) {
        int prevSy = -1;
        for (int y = y0; y < y1; y++) {
            int sy = ymap[y];
            uint32_t* dst = j.fb + (size_t)(j.dy + y) * j.fs + j.dx;
            if (sy != prevSy) { const uint32_t* s = j.src + (size_t)sy * cw; for (int x = 0; x < dw; x++) line[x] = s[xmap[x]]; prevSy = sy; }
            if (ydark[y]) for (int x = 0; x < dw; x++) dst[x] = darken(line[x], j.scan);
            else memcpy(dst, line, (size_t)dw * 4);
        }
        return;
    }
    // bilinear: cada linha da fonte é interpolada na horizontal uma vez (cache de 2 linhas)
    int r0 = -1, r1 = -1;
    auto hrow = [&](int sy, uint32_t* out) { const uint32_t* s = j.src + (size_t)sy * cw; for (int x = 0; x < dw; x++) out[x] = lerp32(s[sx0[x]], s[sx1[x]], swx[x]); };
    for (int y = y0; y < y1; y++) {
        int a = sy0[y], b = a + 1 < ch ? a + 1 : ch - 1; uint32_t w = swy[y];
        if (r0 != a) { if (r1 == a) { uint32_t* t = h0; h0 = h1; h1 = t; r0 = a; r1 = -1; } else { hrow(a, h0); r0 = a; } }
        if (w && r1 != b) { hrow(b, h1); r1 = b; }   // w = 0: a linha de baixo não entra
        uint32_t* dst = j.fb + (size_t)(j.dy + y) * j.fs + j.dx;
        if (w == 0) { if (ydark[y]) for (int x = 0; x < dw; x++) dst[x] = darken(h0[x], j.scan); else memcpy(dst, h0, (size_t)dw * 4); }
        else if (ydark[y]) for (int x = 0; x < dw; x++) dst[x] = darken(lerp32(h0[x], h1[x], w), j.scan);
        else for (int x = 0; x < dw; x++) dst[x] = lerp32(h0[x], h1[x], w);
    }
}
// ---- threads auxiliares da escala: a principal faz a 1ª faixa e as auxiliares as outras.
// Espera por checagem em memória (as esperas do SDL demoram dezenas de ms para acordar no PS4).
#define SCALE_HELPERS 2
static volatile int poolRun = 0; static volatile uint32_t poolGen = 0; static volatile int poolLeft = 0;
static SDL_Thread* poolT[SCALE_HELPERS];
static uint32_t* poolScratch = nullptr; // 3 linhas de FB_W por thread (a principal usa a última)
static void setThreadPrio(const char* who, int prio) { // 256 = mais alta ... 767 = mais baixa (padrão ~700)
    int r = scePthreadSetprio(scePthreadSelf(), prio);
    printf("[retro] prioridade da thread %s: %d (%s)\n", who, prio, r == 0 ? "ok" : "recusada");
}
static void bandOf(int part, int parts, int dh, int* a, int* b) { *a = dh * part / parts; *b = dh * (part + 1) / parts; }
static int poolMain(void* arg) {
    int me = (int)(intptr_t)arg; uint32_t seen = __atomic_load_n(&poolGen, __ATOMIC_ACQUIRE);
    setThreadPrio("de escala", 448);
    uint32_t* line = poolScratch + (size_t)me * 3 * FB_W;
    int idle = 0;
    while (__atomic_load_n(&poolRun, __ATOMIC_ACQUIRE)) {
        uint32_t g = __atomic_load_n(&poolGen, __ATOMIC_ACQUIRE);
        if (g == seen) { if (++idle < 400) __builtin_ia32_pause(); else sceKernelUsleep(150); continue; }
        seen = g; idle = 0;
        int a, b; bandOf(me + 1, SCALE_HELPERS + 1, sj.dh, &a, &b);
        scaleRows(sj, a, b, line, line + FB_W, line + 2 * FB_W);
        __atomic_sub_fetch(&poolLeft, 1, __ATOMIC_ACQ_REL);
    }
    return 0;
}
static void poolStart() {
    if (poolRun) return;
    if (!poolScratch) poolScratch = (uint32_t*)malloc((size_t)(SCALE_HELPERS + 1) * 3 * FB_W * 4);
    if (!poolScratch) return;
    poolRun = 1; int ok = 0;
    for (int i = 0; i < SCALE_HELPERS; i++) { poolT[i] = SDL_CreateThread(poolMain, "lume-scale", (void*)(intptr_t)i); if (poolT[i]) ok++; }
    if (ok < SCALE_HELPERS) { poolRun = 0; for (int i = 0; i < SCALE_HELPERS; i++) if (poolT[i]) { SDL_WaitThread(poolT[i], nullptr); poolT[i] = nullptr; } }
    printf("[retro] escala da imagem: %d threads\n", poolRun ? SCALE_HELPERS + 1 : 1);
}
static void poolStop() {
    if (!poolRun) return;
    __atomic_store_n(&poolRun, 0, __ATOMIC_RELEASE);
    for (int i = 0; i < SCALE_HELPERS; i++) if (poolT[i]) { SDL_WaitThread(poolT[i], nullptr); poolT[i] = nullptr; }
}
// Escala um quadro convertido para o destino fb (stride fs, em pixels). bit = qual destino (bordas).
static void scaleTo(const ConvBuf& c, uint32_t* fb, int fs, int bit) {
    if (!c.px || !c.w || !c.h || !fb) return;
    int smooth = lume_setting("smooth"), scale = lume_setting("scale"), scan = lume_setting("scanlines");
    int cw = (int)c.w, ch = (int)c.h; float aspect = c.aspect;
    int dx, dy, dw, dh; lume_imagem_rect(FB_W, FB_H, ch, aspect, scale, &dx, &dy, &dw, &dh);
    int mode = smooth | (scan << 2) | (scale << 4);
    if (dx != lastDx || dy != lastDy || dw != lastDw || dh != lastDh || mode != lastMode) { // mudou (ou lastDw = -1): todos os destinos limpam as bordas
        clearMask = 0xFF; lastDx = dx; lastDy = dy; lastDw = dw; lastDh = dh; lastMode = mode;
    }
    if (clearMask & bit) {
        for (int yy = 0; yy < FB_H; yy++) { uint32_t* r = fb + (size_t)yy * fs; for (int x = 0; x < FB_W; x++) r[x] = 0xFF000000u; }
        clearMask &= ~bit;
    }
    sj = ScaleJob{c.px, cw, ch, dx, dy, dw, dh, fb, fs, smooth, scan};
    scaleMaps(sj);
    uint64_t t0 = SDL_GetPerformanceCounter();
    if (poolRun && poolScratch) {
        __atomic_store_n(&poolLeft, SCALE_HELPERS, __ATOMIC_RELEASE);
        __atomic_add_fetch(&poolGen, 1, __ATOMIC_ACQ_REL);           // acorda as auxiliares
        int a, b; bandOf(0, SCALE_HELPERS + 1, dh, &a, &b);
        uint32_t* line = poolScratch + (size_t)SCALE_HELPERS * 3 * FB_W;
        scaleRows(sj, a, b, line, line + FB_W, line + 2 * FB_W);
        while (__atomic_load_n(&poolLeft, __ATOMIC_ACQUIRE) > 0) __builtin_ia32_pause();
    } else {
        static uint32_t l0[FB_MAX_W], l1[FB_MAX_W], l2[FB_MAX_W];
        scaleRows(sj, 0, dh, l0, l1, l2);
    }
    perfScale += SDL_GetPerformanceCounter() - t0;
}
// Menu de pausa: o último quadro no framebuffer da interface.
static void scaleToFb() {
    int i = cvShown >= 0 ? cvShown : (cvReady >= 0 ? cvReady : cvRender);
    scaleTo(cv[i], lume_framebuffer(), FB_W, 0x80);
}
static void videoRefresh(const void* data, unsigned w, unsigned h, size_t pitch) {
#ifdef LUME_LINUX
    if (data == RETRO_HW_FRAME_BUFFER_VALID && lume_gl_ativo() && !skipVideo) { // quadro da placa de vídeo
        data = lume_gl_ler(&w, &h, &pitch);
        pixfmt = RETRO_PIXEL_FORMAT_XRGB8888;
    }
#endif
    if (!data || data == RETRO_HW_FRAME_BUFFER_VALID || !w || !h || skipVideo) return; // repetido ou pulado
    uint64_t t0 = SDL_GetPerformanceCounter();
    bool swap = rotation & 1;
    unsigned cw = swap ? h : w, ch = swap ? w : h;
    ConvBuf& c = cv[cvRender];
    if (c.cap < (size_t)cw * ch) { free(c.px); c.cap = (size_t)cw * ch; c.px = (uint32_t*)malloc(c.cap * 4); if (!c.px) { c.cap = 0; return; } }
    uint32_t* conv = c.px;
    for (unsigned y = 0; y < h; y++) {
        const uint8_t* row = (const uint8_t*)data + y * pitch;
        if (!rotation) { // caminho rápido
            uint32_t* d = conv + y * cw;
            if (pixfmt == RETRO_PIXEL_FORMAT_XRGB8888) for (unsigned x = 0; x < w; x++) d[x] = ((const uint32_t*)row)[x] | 0xFF000000u;
            else { const uint16_t* s = (const uint16_t*)row; for (unsigned x = 0; x < w; x++) d[x] = lut16[s[x]]; }
            continue;
        }
        for (unsigned x = 0; x < w; x++) {
            uint32_t px = pixfmt == RETRO_PIXEL_FORMAT_XRGB8888 ? (((const uint32_t*)row)[x] | 0xFF000000u) : lut16[((const uint16_t*)row)[x]];
            unsigned nx, ny;
            switch (rotation) { case 1: nx = y; ny = w - 1 - x; break; case 2: nx = w - 1 - x; ny = h - 1 - y; break; case 3: nx = h - 1 - y; ny = x; break; default: nx = x; ny = y; }
            conv[ny * cw + nx] = px;
        }
    }
    float aspect = av.geometry.aspect_ratio > 0 ? av.geometry.aspect_ratio : (float)w / h;
    c.w = cw; c.h = ch; c.aspect = swap ? 1.f / aspect : aspect;
    frameReady = true;
    perfVideo += SDL_GetPerformanceCounter() - t0;
}

// ------------------------------------------------------------------ áudio (anel + thread do sceAudioOut)
#define RING 16384  // quadros estéreo (~340 ms a 48 kHz)
static int16_t ring[RING * 2];
static volatile uint32_t rHead = 0, rTail = 0; // head: escrita (emulador), tail: leitura (thread)
static volatile int audioRun = 0; static SDL_Thread* audioThread = nullptr; static int audioPort = -1;
static double rsPos = 0, rsStep = 1; static int16_t rsPrev[2];
static uint32_t ringFill() { return (rHead - rTail) & (RING - 1); }
static void setThreadPrio(const char* who, int prio);
static int16_t lastOut[2]; static volatile uint32_t underruns = 0; // som: última amostra e vezes que a fila secou
#define AUDIO_TARGET 3200  // quadros na fila de som (~67 ms a 48 kHz); 2.2.0 usava 2400
static int audioMain(void*) {
    static int16_t buf[256 * 2];
    setThreadPrio("do som", 288);
    while (audioRun) {
        uint32_t fill = ringFill();
        // 2.2.1: se a fila não tem 256 quadros, toca o que tem e completa segurando a última amostra e
        // baixando o volume aos poucos (antes era um bloco de silêncio, que estalava)
        uint32_t take = fill < 256 ? fill : 256, t = rTail;
        for (uint32_t i = 0; i < take; i++) { buf[i * 2] = ring[t * 2]; buf[i * 2 + 1] = ring[t * 2 + 1]; t = (t + 1) & (RING - 1); }
        if (take) { __atomic_store_n(&rTail, t, __ATOMIC_RELEASE); lastOut[0] = buf[take * 2 - 2]; lastOut[1] = buf[take * 2 - 1]; }
        if (take < 256) { underruns++; for (uint32_t i = take; i < 256; i++) { lastOut[0] = (int16_t)(lastOut[0] * 15 / 16); lastOut[1] = (int16_t)(lastOut[1] * 15 / 16); buf[i * 2] = lastOut[0]; buf[i * 2 + 1] = lastOut[1]; } }
        sceAudioOutOutput(audioPort, buf); // bloqueia até o hardware consumir: dá o ritmo
    }
    return 0;
}
static void ringPush(int16_t l, int16_t r) {
    uint32_t h = rHead, n = (h + 1) & (RING - 1);
    if (n == __atomic_load_n(&rTail, __ATOMIC_ACQUIRE)) return; // cheio: descarta
    ring[h * 2] = l; ring[h * 2 + 1] = r; __atomic_store_n(&rHead, n, __ATOMIC_RELEASE);
}
static void pushAudio(const int16_t* in, size_t frames) {
    // reamostragem linear da taxa do core para 48 kHz, com um ajuste fino (±0,5%) que mantém o
    // anel perto de 50 ms: evita estalos sem o jogo acelerar ou atrasar
    double rate = av.timing.sample_rate > 0 ? av.timing.sample_rate : 48000.0;
    double fill = ringFill(), target = AUDIO_TARGET;
    // ajuste fino (±1%) que mantém o anel perto de 50 ms; em compasso com a tela é ele que absorve a
    // diferença entre o ritmo do jogo (ex.: 60,1 Hz) e o da TV (59,94 Hz) sem estalos
    // 2.2.1: até ±1,5% quando a fila está longe do alvo (recupera mais rápido depois de um quadro lento)
    double adj = 1.0 + 0.015 * (fill - target) / target; if (adj < 0.985) adj = 0.985; if (adj > 1.015) adj = 1.015;
    rsStep = rate / 48000.0 * adj;
    for (size_t i = 0; i < frames; i++) {
        int16_t cl = in[i * 2], cr = in[i * 2 + 1];
        while (rsPos < 1.0) { ringPush((int16_t)(rsPrev[0] + (cl - rsPrev[0]) * rsPos), (int16_t)(rsPrev[1] + (cr - rsPrev[1]) * rsPos)); rsPos += rsStep; }
        rsPos -= 1.0; rsPrev[0] = cl; rsPrev[1] = cr;
    }
}
static size_t audioBatch(const int16_t* data, size_t frames) { pushAudio(data, frames); return frames; }
static int16_t oneBuf[512 * 2]; static int oneN = 0;
static void audioSample(int16_t l, int16_t r) { oneBuf[oneN * 2] = l; oneBuf[oneN * 2 + 1] = r; if (++oneN == 512) { pushAudio(oneBuf, oneN); oneN = 0; } }
static bool audioStart() {
    if (audioPort < 0) {
        int ri = sceAudioOutInit();
        // A saída principal (a da TV) é aberta com o usuário "sistema" (0xFF), como no exemplo oficial do
        // OpenOrbis. Com o usuário logado o PS4 recusa e o jogo ficava sem som (1.0.x–1.2.2).
        audioPort = sceAudioOutOpen(ORBIS_USER_SERVICE_USER_ID_SYSTEM, ORBIS_AUDIO_OUT_PORT_TYPE_MAIN, 0, 256, 48000, ORBIS_AUDIO_OUT_PARAM_FORMAT_S16_STEREO);
        printf("[retro] som: sceAudioOutInit 0x%08X, sceAudioOutOpen %d (0x%08X)\n", (unsigned)ri, audioPort, (unsigned)audioPort);
        if (audioPort <= 0) { int keep = audioPort; audioPort = -1; printf("[retro] sem som: sceAudioOutOpen falhou (0x%08X)\n", (unsigned)keep); return false; }
    }
    rHead = rTail = 0; rsPos = 0; rsPrev[0] = rsPrev[1] = 0; oneN = 0; lastOut[0] = lastOut[1] = 0;
    audioRun = 1; audioThread = SDL_CreateThread(audioMain, "lume-audio", nullptr);
    return audioThread != nullptr;
}
static void audioStop() { if (audioThread) { audioRun = 0; SDL_WaitThread(audioThread, nullptr); audioThread = nullptr; } }

// ------------------------------------------------------------------ controle
static int pads[8] = {-1, -1, -1, -1, -1, -1, -1, -1}, padUser[8] = {-1, -1, -1, -1, -1, -1, -1, -1}, padOn[8];   // usados: LUME_MAX_JOG
struct PadState { uint32_t raw; uint16_t mask; int16_t ax[2][2]; uint8_t l2, r2; };
static PadState ps[LUME_MAX_JOG];
static uint32_t lastRaw = 0;
// 2.4.8: botões configuráveis (lume_botoes.h). btMap = o que vale para o console do jogo aberto.
#define BOTOES_FILE "/data/lume-retro/botoes.txt"
static LumeBotoes botoes; static bool botoesLoaded = false, botoesChanged = false;
static char curCon[24] = ""; static const char* curConName = ""; static int btMap[BT_NFUNC] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11};
static const uint32_t PAD_BITS[BT_NPHYS] = {ORBIS_PAD_BUTTON_CROSS, ORBIS_PAD_BUTTON_CIRCLE, ORBIS_PAD_BUTTON_SQUARE, ORBIS_PAD_BUTTON_TRIANGLE,
    ORBIS_PAD_BUTTON_L1, ORBIS_PAD_BUTTON_R1, ORBIS_PAD_BUTTON_L2, ORBIS_PAD_BUTTON_R2, ORBIS_PAD_BUTTON_L3, ORBIS_PAD_BUTTON_R3,
    ORBIS_PAD_BUTTON_OPTIONS, ORBIS_PAD_BUTTON_TOUCH_PAD, 0};
static void botoesLoad() {
    if (botoesLoaded) return; botoesLoaded = true; lume_bt_init(&botoes);
    size_t len = 0; uint8_t* t = readAll(BOTOES_FILE, &len, 64 * 1024);
    if (t) { lume_bt_load(&botoes, (const char*)t, (int)len); free(t); }
}
static void botoesApply() { lume_bt_effective(&botoes, curCon, btMap); }
static void botoesSave() {
    if (!botoesChanged) return;
    static char buf[BT_MAXCON * BT_NFUNC * 48 + 1024]; int n = lume_bt_dump(&botoes, buf, sizeof buf);
    mkdirs("/data/lume-retro");
    if (n == 0) remove(BOTOES_FILE); else if (!lume_gravar_seguro(BOTOES_FILE, buf, (size_t)n)) return;
    botoesChanged = false;
}
// ---- vários jogadores. Cada controle é um usuário (PS4: até 4 logados; Bartop: até 8 controles) e pads[0] é o jogador 1.
// O adaptador de cada console e como ligá-lo ficam em lume_jogadores.h. Ele liga sozinho com 3 ou mais controles e
// pode ser trocado no menu de pausa ("Jogadores").
static void osd(const char* t);
static void mtapApply();
static int padCount() { int n = 0; for (int p = 0; p < LUME_MAX_JOG; p++) n += padOn[p]; return n; }
static void openExtraPads() {
    pads[0] = padMain; padUser[0] = mainUser; padOn[0] = 1;
    OrbisUserServiceLoginUserIdList list; if (sceUserServiceGetLoginUserIdList(&list) != 0) return;
    int antes = 0, agora = 0;
    for (int k = 1; k < LUME_MAX_JOG; k++) {
        antes |= padOn[k] << k; padOn[k] = 0;
        for (int i = 0; i < ORBIS_USER_SERVICE_MAX_LOGIN_USERS; i++) if (pads[k] >= 0 && list.userId[i] == padUser[k]) padOn[k] = 1;
    }
    for (int i = 0; i < ORBIS_USER_SERVICE_MAX_LOGIN_USERS; i++) {
        int u = list.userId[i]; if (u == ORBIS_USER_SERVICE_USER_ID_INVALID || u == mainUser) continue;
        int p = lume_jog_lugar(padUser, padOn, LUME_MAX_JOG, u);
        if (p < 1 || (padUser[p] == u && pads[p] >= 0)) continue;
        int h = scePadOpen(u, 0, 0, NULL);
        if (h >= 0) { pads[p] = h; padUser[p] = u; padOn[p] = 1; printf("[retro] controle %d: usuario %d\n", p + 1, u); }
    }
    for (int k = 1; k < LUME_MAX_JOG; k++) agora |= padOn[k] << k;
    if (agora != antes && mtapKind == MT_SATURN && mtapMode) mtapApply();   // o Saturn mostra quem está ligado no adaptador
}
static const char* mtapLabel() { static char b[80]; lume_jog_nome(mtapKind, mtapMode, b, sizeof b); return b; }
static void mtapApply() {
    if (!C) return;
    for (int p = 0; p < mtapPorts; p++) C->set_controller_port_device((unsigned)p, lume_jog_aparelho(mtapKind, mtapMode, p, p < LUME_MAX_JOG && padOn[p]));
    optsUpdated = true;   // alguns ligam por opção: o core relê (ver environment)
    printf("[retro] jogadores: %s (%d controles)\n", mtapLabel(), padCount());
}
static void mtapAuto() { // 3+ controles: liga o adaptador (se o usuário não escolheu outra coisa)
    if (mtapUserSet || mtapMode || !lume_jog_liga_sozinho(mtapKind, padCount())) return;
    mtapMode = 1; mtapApply();
    char m[120]; snprintf(m, sizeof m, "Jogadores: %s", mtapLabel()); osd(m);
}
static int16_t axis(uint8_t v) { int d = (int)v - 128; return (int16_t)(d >= 0 ? d * 32767 / 127 : d * 32768 / 128); }
static void pollPads() {
    for (int p = 0; p < LUME_MAX_JOG; p++) {
        PadState& s = ps[p];
        if (pads[p] < 0) { s = PadState(); continue; }
        OrbisPadData d; if (scePadReadState(pads[p], &d) != 0 || !d.connected) { s.raw = 0; s.mask = 0; continue; }
        uint32_t b = d.buttons; s.raw = b; uint16_t m = 0;
        m = lume_bt_mask(btMap, b, PAD_BITS);   // botões do jeito que a pessoa configurou (padrão: Cruz = B, Bola = A...)
        if (b & ORBIS_PAD_BUTTON_UP) m |= 1 << RETRO_DEVICE_ID_JOYPAD_UP;
        if (b & ORBIS_PAD_BUTTON_DOWN) m |= 1 << RETRO_DEVICE_ID_JOYPAD_DOWN;
        if (b & ORBIS_PAD_BUTTON_LEFT) m |= 1 << RETRO_DEVICE_ID_JOYPAD_LEFT;
        if (b & ORBIS_PAD_BUTTON_RIGHT) m |= 1 << RETRO_DEVICE_ID_JOYPAD_RIGHT;
        // analógico esquerdo também vale como direcional
        int sx = (int)d.leftStick.x - 128, sy = (int)d.leftStick.y - 128;
        if (sx < -64) m |= 1 << RETRO_DEVICE_ID_JOYPAD_LEFT; if (sx > 64) m |= 1 << RETRO_DEVICE_ID_JOYPAD_RIGHT;
        if (sy < -64) m |= 1 << RETRO_DEVICE_ID_JOYPAD_UP;   if (sy > 64) m |= 1 << RETRO_DEVICE_ID_JOYPAD_DOWN;
        s.mask = m;
        s.ax[0][0] = axis(d.leftStick.x); s.ax[0][1] = axis(d.leftStick.y);
        s.ax[1][0] = axis(d.rightStick.x); s.ax[1][1] = axis(d.rightStick.y);
        s.l2 = d.analogButtons.l2; s.r2 = d.analogButtons.r2;
    }
    lastRaw = ps[0].raw;
}
static bool inputBlocked = false; // menu acabou de fechar: ignora até soltar os botões
static void inputPoll() {}
static int16_t inputState(unsigned port, unsigned device, unsigned index, unsigned id) {
    port = lume_jog_controle(mtapKind, mtapMode, port);
    if (port >= LUME_MAX_JOG || inputBlocked) return 0;
    const PadState& s = ps[port];
    switch (device & RETRO_DEVICE_MASK) {
        case RETRO_DEVICE_JOYPAD:
            if (id == RETRO_DEVICE_ID_JOYPAD_MASK) return (int16_t)s.mask;
            return id < 16 ? (s.mask >> id) & 1 : 0;
        case RETRO_DEVICE_ANALOG:
            if (index == RETRO_DEVICE_INDEX_ANALOG_BUTTON) { // L2/R2 analógicos seguem o gatilho escolhido para a função
                if (id == RETRO_DEVICE_ID_JOYPAD_L2 || id == RETRO_DEVICE_ID_JOYPAD_R2) {
                    int ph = btMap[id == RETRO_DEVICE_ID_JOYPAD_L2 ? BT_L2 : BT_R2];
                    if (ph == BT_PL2) return (int16_t)(s.l2 * 128); if (ph == BT_PR2) return (int16_t)(s.r2 * 128);
                }
                return (id < 16 && ((s.mask >> id) & 1)) ? 32767 : 0;
            }
            if (index <= RETRO_DEVICE_INDEX_ANALOG_RIGHT && id <= RETRO_DEVICE_ID_ANALOG_Y) return s.ax[index][id];
            return 0;
    }
    return 0;
}

// ------------------------------------------------------------------ saves e estados
static uint8_t* sramCopy = nullptr; static size_t sramLen = 0;
static void sramLoad() {
    size_t n = C->get_memory_size(RETRO_MEMORY_SAVE_RAM); void* p = C->get_memory_data(RETRO_MEMORY_SAVE_RAM);
    if (!n || !p) return;
    size_t len = 0; uint8_t* b = readAll(savePath, &len, 64u << 20);
    if (b) { memcpy(p, b, len < n ? len : n); free(b); printf("[retro] save carregado (%u bytes)\n", (unsigned)len); }
    free(sramCopy); sramCopy = (uint8_t*)malloc(n); memcpy(sramCopy, p, n); sramLen = n;
}
static void sramSave(bool force) {
    size_t n = C->get_memory_size(RETRO_MEMORY_SAVE_RAM); void* p = C->get_memory_data(RETRO_MEMORY_SAVE_RAM);
    if (!n || !p) return;
    if (!force && sramCopy && sramLen == n && memcmp(sramCopy, p, n) == 0) return;
    if (lume_gravar_seguro(savePath, p, n)) { if (sramLen != n) { free(sramCopy); sramCopy = (uint8_t*)malloc(n); sramLen = n; } memcpy(sramCopy, p, n); }
}
static bool stateSave() {
    size_t n = C->serialize_size(); if (!n) return false;
    char p[420]; lume_state_path(p, sizeof p, stateBase, stateSlot);
    void* b = malloc(n); bool ok = b && C->serialize(b, n) && lume_gravar_seguro(p, b, n); free(b); return ok;
}
static bool stateLoad() {
    char p[420]; lume_state_path(p, sizeof p, stateBase, stateSlot);
    size_t len = 0; uint8_t* b = readAll(p, &len, 256u << 20); if (!b) return false;
    bool ok = C->unserialize(b, len); free(b); return ok;
}

// ---- temperatura do PS4 (contador na tela e rodapé do menu de pausa). Funções do libkernel; com GoldHEN
// o app homebrew costuma poder ler. Se o PS4 recusar, mostra "não informou".
extern "C" int sceKernelGetCpuTemperature(int* temp);
extern "C" int sceKernelGetSocSensorTemperature(int sensor, int* temp);
static int tCpu = -1, tSoc = -1;
static int tempFix(int r, int t) { if (r != 0) return -1; if (t > 1000) t /= 1000; return (t > 0 && t < 150) ? t : -1; } // °C (alguns firmwares dão m°C)
static void readTemps() {
    int t = 0; int r = sceKernelGetCpuTemperature(&t); tCpu = tempFix(r, t);
    t = 0; r = sceKernelGetSocSensorTemperature(0, &t); tSoc = tempFix(r, t);
}
static void tempText(char* out, int n) {
    if (tCpu < 0 && tSoc < 0) { snprintf(out, n, "Temperatura: o PS4 não informou"); return; }
    char a[32] = "", b[40] = "";
    if (tCpu >= 0) snprintf(a, sizeof a, "CPU %d \xC2\xB0" "C", tCpu);
    if (tSoc >= 0) snprintf(b, sizeof b, "%sAPU %d \xC2\xB0" "C", tCpu >= 0 ? "  \xE2\x80\xA2  " : "", tSoc);
    snprintf(out, n, "%s%s%s", a, b, (tCpu >= 80 || tSoc >= 80) ? "  \xE2\x80\xA2  quente!" : "");
}

// ------------------------------------------------------------------ menu de pausa
static void osd(const char* t) { snprintf(osdText, sizeof osdText, "%s", t); osdUntil = SDL_GetTicks() + 2000; }
enum { M_CONTINUE, M_SAVE, M_LOAD, M_DISK, M_SMOOTH, M_SCALE, M_SCAN, M_OPTS, M_RESET, M_EXIT, M_MTAP, M_HUD, M_BUTTONS, M_INTRO };
static const int MENU_ROWS = 9; // linhas visíveis (o resto rola)

// Desenha o menu sobre `snap` mostrando no máximo MENU_ROWS itens em volta do selecionado.
static void drawMenu(uint32_t* snap, const char* title, const char* const* items, int n, int sel, const char* foot) {
    uint32_t* fb = lume_framebuffer();
    if (snap) memcpy(fb, snap, (size_t)FB_W * FB_H * 4);
    int first = sel - MENU_ROWS / 2; if (first > n - MENU_ROWS) first = n - MENU_ROWS; if (first < 0) first = 0;
    int cnt = n - first < MENU_ROWS ? n - first : MENU_ROWS;
    lume_draw_game_menu(title, items + first, cnt, sel - first, foot);
    presentFn();
}
// Lê o controle do jogador 1 e devolve os botões que acabaram de ser apertados (com repetição no direcional).
#ifdef LUME_LINUX
static void fotoMenu() {   // lume-botao foto com o menu de pausa aberto (ele só redesenha quando algo muda)
    static SDL_Surface* s = SDL_CreateRGBSurfaceFrom(lume_framebuffer(), FB_W, FB_H, 32, FB_W * 4, 0x00FF0000, 0x0000FF00, 0x000000FF, 0);
    if (s) lume_linux_foto(s);
    if (lume_remoto_pede_quadro()) lume_remoto_quadro(lume_framebuffer(), FB_W, FB_H, FB_W * 4, FB_W, FB_H, 0, 0, FB_W, FB_H, 1);
}
#else
static void fotoMenu() {}
#endif
static uint32_t menuButtons(uint32_t& prev, uint32_t& heldSince) {
    fotoMenu();
#ifdef LUME_LINUX
    if (lume_linux_fechar_pendente()) return ORBIS_PAD_BUTTON_CIRCLE;   // pediram para fechar o Lume: sai dos menus
#endif
    pollPads(); uint32_t b = ps[0].raw;
    uint32_t down = prev == ~0u ? 0 : (b & ~prev);
    const uint32_t DIRS = ORBIS_PAD_BUTTON_UP | ORBIS_PAD_BUTTON_DOWN | ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT;
    if (b & DIRS) { if (down & DIRS) heldSince = SDL_GetTicks(); else if (SDL_GetTicks() - heldSince > 380) { down |= b & DIRS; heldSince = SDL_GetTicks() - 300; } }
    prev = b; return down;
}
static const char* optValueLabel(const char* v) {
    if (!strcmp(v, "enabled")) return "Ligado"; if (!strcmp(v, "disabled")) return "Desligado";
    if (!strcmp(v, "auto") || !strcmp(v, "Auto")) return "Automático"; return v;
}

// "Opções do emulador": as opções que o próprio core oferece (como no RetroArch).
static void coreOptionsMenu(uint32_t* snap, const char* coreName) {
    if (!nOpts) { osd("Este emulador não tem opções"); return; }
    static char labels[256][200]; const char* items[256];
    int sel = 0; uint32_t prev = ~0u, hs = 0; bool redraw = true;
    char title[120]; snprintf(title, sizeof title, "Opções do emulador \xE2\x80\xA2 %s", coreName);
    for (;;) {
        uint32_t d = menuButtons(prev, hs);
        if (d & ORBIS_PAD_BUTTON_UP) { sel = (sel + nOpts - 1) % nOpts; redraw = true; }
        if (d & ORBIS_PAD_BUTTON_DOWN) { sel = (sel + 1) % nOpts; redraw = true; }
        if (d & (ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT | ORBIS_PAD_BUTTON_CROSS)) {
            Opt& o = opts[sel]; int n = optChoiceCount(o);
            if (n > 1) {
                int i = (optIndex(o) + ((d & ORBIS_PAD_BUTTON_LEFT) ? n - 1 : 1)) % n;
                optChoice(o, i, o.value, sizeof o.value); optsUpdated = optsChanged = true; redraw = true;
            }
        }
        if (d & ORBIS_PAD_BUTTON_CIRCLE) break;
        if (redraw) {
            for (int i = 0; i < nOpts; i++) {
                const char* desc = opts[i].desc[0] ? opts[i].desc : opts[i].key;
                if (i == sel) snprintf(labels[i], sizeof labels[i], "%s:  < %s >", desc, optValueLabel(opts[i].value));
                else snprintf(labels[i], sizeof labels[i], "%s:  %s", desc, optValueLabel(opts[i].value));
                items[i] = labels[i];
            }
            drawMenu(snap, title, items, nOpts, sel, "Esquerda/direita muda   \xE2\x80\xA2   Bola volta");
            redraw = false;
        }
        SDL_Delay(16);
    }
    optsSave();
}

// "Botões do controle" (2.4.8): troca o botão de cada função, para todos os consoles ou só para este.
static void buttonsMenu(uint32_t* snap, const char* conName) {
    enum { R_SCOPE = 0, R_FUNC0 = 1, R_SWAP = R_FUNC0 + BT_NFUNC, R_RESET, R_BACK, R_N };
    static char labels[R_N][200]; const char* items[R_N];
    bool onlyThis = lume_bt_console_has(&botoes, curCon);
    int sel = R_FUNC0; uint32_t prev = ~0u, hs = 0; bool redraw = true;
    char title[120]; snprintf(title, sizeof title, "Botões do controle \xE2\x80\xA2 %s", conName);
    for (;;) {
        uint32_t d = menuButtons(prev, hs);
        const char* layer = onlyThis ? curCon : nullptr;
        if (d & ORBIS_PAD_BUTTON_UP) { sel = (sel + R_N - 1) % R_N; redraw = true; }
        if (d & ORBIS_PAD_BUTTON_DOWN) { sel = (sel + 1) % R_N; redraw = true; }
        if (d & ORBIS_PAD_BUTTON_CIRCLE) break;
        bool change = d & (ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT | ORBIS_PAD_BUTTON_CROSS);
        int step = (d & ORBIS_PAD_BUTTON_LEFT) ? -1 : 1;
        if (change && sel == R_SCOPE) { onlyThis = !onlyThis; redraw = true; }
        else if (change && sel >= R_FUNC0 && sel < R_FUNC0 + BT_NFUNC) { lume_bt_cycle(&botoes, layer, sel - R_FUNC0, step); botoesChanged = true; redraw = true; }
        else if ((d & ORBIS_PAD_BUTTON_CROSS) && sel == R_SWAP) { lume_bt_swap_phys(&botoes, layer, BT_CRUZ, BT_BOLA); botoesChanged = true; redraw = true; osd("Cruz e Bola trocados"); }
        else if ((d & ORBIS_PAD_BUTTON_CROSS) && sel == R_RESET) {
            lume_bt_reset(&botoes, layer); botoesChanged = true; redraw = true;
            osd(onlyThis ? "Este console voltou a usar os botões de todos os consoles" : "Botões de todos os consoles voltaram ao padrão");
        }
        else if ((d & ORBIS_PAD_BUTTON_CROSS) && sel == R_BACK) break;
        if (redraw) {
            botoesApply();
            int m[BT_NFUNC]; lume_bt_effective(&botoes, onlyThis ? curCon : nullptr, m);
            snprintf(labels[R_SCOPE], sizeof labels[R_SCOPE], sel == R_SCOPE ? "Valer para:  < %s >" : "Valer para:  %s", onlyThis ? conName : "Todos os consoles");
            for (int f = 0; f < BT_NFUNC; f++) {
                int c = lume_bt_conflict(m, f); char extra[64] = "";
                if (c >= 0) snprintf(extra, sizeof extra, "   (também em %s)", BT_FUNC_KEY[c]);
                snprintf(labels[R_FUNC0 + f], sizeof labels[0], sel == R_FUNC0 + f ? "Função %s:  < %s >%s" : "Função %s:  %s%s", BT_FUNC_NAME[f], BT_PHYS_NAME[m[f]], extra);
            }
            snprintf(labels[R_SWAP], sizeof labels[0], "Inverter Cruz e Bola");
            snprintf(labels[R_RESET], sizeof labels[0], onlyThis ? "Restaurar padrão (usar os de todos os consoles)" : "Restaurar padrão");
            snprintf(labels[R_BACK], sizeof labels[0], "Voltar");
            for (int i = 0; i < R_N; i++) items[i] = labels[i];
            drawMenu(snap, title, items, R_N, sel, "Esquerda/direita troca o botão   \xE2\x80\xA2   Fica salvo   \xE2\x80\xA2   Bola volta");
            redraw = false;
        }
        SDL_Delay(16);
    }
    botoesApply(); botoesSave();
}

// "Salvar estado" / "Carregar estado" (2.4.8): escolhe o espaço (1 a LUME_STATE_SLOTS) vendo a data e a hora
// de cada um. Devolve o espaço escolhido ou 0 (voltou). Carregar não aceita espaço vazio.
static int slotsMenu(uint32_t* snap, bool save) {
    static char labels[LUME_STATE_SLOTS][120]; const char* items[LUME_STATE_SLOTS]; bool has[LUME_STATE_SLOTS];
    for (int i = 0; i < LUME_STATE_SLOTS; i++) {
        char p[420]; lume_state_path(p, sizeof p, stateBase, i + 1);
        struct stat st; has[i] = stat(p, &st) == 0 && st.st_size > 0;
        if (has[i]) { time_t t = st.st_mtime; struct tm tmv; memset(&tmv, 0, sizeof tmv); localtime_r(&t, &tmv);
            lume_state_label(labels[i], sizeof labels[i], i + 1, 1, tmv.tm_mday, tmv.tm_mon + 1, tmv.tm_year + 1900, tmv.tm_hour, tmv.tm_min); }
        else lume_state_label(labels[i], sizeof labels[i], i + 1, 0, 0, 0, 0, 0, 0);
        items[i] = labels[i];
    }
    int sel = stateSlot - 1; uint32_t prev = ~0u, hs = 0; bool redraw = true; const char* foot;
    const char* title = save ? "Salvar estado \xE2\x80\xA2 escolha o espaço" : "Carregar estado \xE2\x80\xA2 escolha o espaço";
    const char* footBase = save ? "Cruz salva (substitui o que estiver no espaço)   \xE2\x80\xA2   Bola volta" : "Cruz carrega   \xE2\x80\xA2   Bola volta";
    foot = footBase;
    for (;;) {
        uint32_t d = menuButtons(prev, hs);
        if (d & ORBIS_PAD_BUTTON_UP) { sel = (sel + LUME_STATE_SLOTS - 1) % LUME_STATE_SLOTS; foot = footBase; redraw = true; }
        if (d & ORBIS_PAD_BUTTON_DOWN) { sel = (sel + 1) % LUME_STATE_SLOTS; foot = footBase; redraw = true; }
        if (d & ORBIS_PAD_BUTTON_CIRCLE) return 0;
        if (d & ORBIS_PAD_BUTTON_CROSS) { if (save || has[sel]) return sel + 1; foot = "Este espaço está vazio: escolha um com data"; redraw = true; }
        if (redraw) { drawMenu(snap, title, items, LUME_STATE_SLOTS, sel, foot); redraw = false; }
        SDL_Delay(16);
    }
}

static int pauseMenu(const char* title) {
    uint32_t* fb = lume_framebuffer();
    uint32_t* snap = (uint32_t*)malloc((size_t)FB_W * FB_H * 4); if (snap) memcpy(snap, fb, (size_t)FB_W * FB_H * 4);
    static const char* SET_KEY[4] = {"smooth", "scale", "scanlines", "hud"};
    static const char* SET_NAME[4] = {"Suavização", "Tamanho", "TV antiga", "Contador na tela"};
    auto si = [](int id) { return id == M_HUD ? 3 : id - M_SMOOTH; };
    char foot[200]; { readTemps(); char tt[96]; tempText(tt, sizeof tt);
      snprintf(foot, sizeof foot, "Cruz confirma   \xE2\x80\xA2   Esquerda/direita muda   \xE2\x80\xA2   Bola volta ao jogo   \xE2\x80\xA2   %s", tt); }
    const LumeAbertura* intro = lume_abertura(SYSTEMS[curSys].folder); Opt* introOpt = nullptr;
    if (intro) for (int i = 0; i < nOpts; i++) if (!strcmp(opts[i].key, intro->chave)) introOpt = &opts[i];
    bool introBios = introOpt && lume_abertura_tem_bios(intro, BIOS_DIR);
    int ids[14]; int n = 0;
    ids[n++] = M_CONTINUE; ids[n++] = M_SAVE; ids[n++] = M_LOAD;
    if (hasDisk && diskCb.get_num_images && diskCb.get_num_images() > 1) ids[n++] = M_DISK;
    if (lume_jog_modos(mtapKind)) ids[n++] = M_MTAP;
    ids[n++] = M_BUTTONS; ids[n++] = M_SMOOTH; ids[n++] = M_SCALE; ids[n++] = M_SCAN; ids[n++] = M_HUD;
    if (introOpt) ids[n++] = M_INTRO;
    ids[n++] = M_OPTS;
    ids[n++] = M_RESET; ids[n++] = M_EXIT;
    static char labels[14][120]; const char* items[14];
    int sel = 0; uint32_t prev = ~0u, hs = 0; int result = M_CONTINUE; bool redraw = true;
    for (;;) {
        uint32_t d = menuButtons(prev, hs);
        if (d & ORBIS_PAD_BUTTON_UP) { sel = (sel + n - 1) % n; redraw = true; }
        if (d & ORBIS_PAD_BUTTON_DOWN) { sel = (sel + 1) % n; redraw = true; }
        if (d & (ORBIS_PAD_BUTTON_CIRCLE | ORBIS_PAD_BUTTON_TOUCH_PAD)) { result = M_CONTINUE; break; }
        int id = ids[sel];
        bool isSet = id == M_SMOOTH || id == M_SCALE || id == M_SCAN || id == M_HUD;
        if (id == M_MTAP && (d & (ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT | ORBIS_PAD_BUTTON_CROSS))) {
            int cnt = lume_jog_modos(mtapKind); mtapMode = (mtapMode + ((d & ORBIS_PAD_BUTTON_LEFT) ? cnt - 1 : 1)) % cnt;
            mtapUserSet = true; mtapApply(); redraw = true;
        } else if (id == M_INTRO && (d & (ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT | ORBIS_PAD_BUTTON_CROSS))) {
            snprintf(introOpt->value, sizeof introOpt->value, "%s", strcmp(introOpt->value, intro->desliga) ? intro->desliga : intro->liga);
            optsChanged = true; optsSave(); redraw = true;   // vale na próxima vez que o jogo abrir
        } else if (isSet && (d & (ORBIS_PAD_BUTTON_LEFT | ORBIS_PAD_BUTTON_RIGHT | ORBIS_PAD_BUTTON_CROSS))) {
            const char* key = SET_KEY[si(id)]; int cnt = lume_setting_count(key);
            lume_setting_set(key, (lume_setting(key) + ((d & ORBIS_PAD_BUTTON_LEFT) ? cnt - 1 : 1)) % cnt);
            lastDw = -1; scaleToFb(); if (snap) memcpy(snap, fb, (size_t)FB_W * FB_H * 4); // mostra o efeito na hora (bordas limpas)
            redraw = true;
        } else if (d & ORBIS_PAD_BUTTON_CROSS) {
            if (id == M_OPTS) { coreOptionsMenu(snap, C->name); prev = ~0u; redraw = true; }
            else if (id == M_BUTTONS) { buttonsMenu(snap, curConName); prev = ~0u; redraw = true; }
            else if (id == M_SAVE || id == M_LOAD) { int s = slotsMenu(snap, id == M_SAVE); prev = ~0u; redraw = true; if (s) { stateSlot = s; result = id; break; } }
            else { result = id; break; }
        }
        if (redraw) {
            for (int i = 0; i < n; i++) {
                int k = ids[i];
                switch (k) {
                    case M_CONTINUE: snprintf(labels[i], sizeof labels[i], "Continuar"); break;
                    case M_SAVE: snprintf(labels[i], sizeof labels[i], "Salvar estado"); break;
                    case M_LOAD: snprintf(labels[i], sizeof labels[i], "Carregar estado"); break;
                    case M_DISK: snprintf(labels[i], sizeof labels[i], "Trocar disco (agora: %u de %u)", diskCb.get_image_index() + 1, diskCb.get_num_images()); break;
                    case M_OPTS: snprintf(labels[i], sizeof labels[i], "Opções do emulador"); break;
                    case M_BUTTONS: snprintf(labels[i], sizeof labels[i], "Botões do controle"); break;
                    case M_MTAP: snprintf(labels[i], sizeof labels[i], i == sel ? "Jogadores:  < %s >" : "Jogadores:  %s", mtapLabel()); break;
                    case M_INTRO: {
                        const char* v = !strcmp(introOpt->value, intro->desliga) ? "Desligada" : introBios ? "Ligada" : "Ligada (falta a BIOS)";
                        snprintf(labels[i], sizeof labels[i], i == sel ? "Abertura do console:  < %s >" : "Abertura do console:  %s", v); break;
                    }
                    case M_RESET: snprintf(labels[i], sizeof labels[i], "Reiniciar o jogo"); break;
                    case M_EXIT: snprintf(labels[i], sizeof labels[i], "Sair do jogo"); break;
                    default: {
                        const char* key = SET_KEY[si(k)];
                        snprintf(labels[i], sizeof labels[i], i == sel ? "%s:  < %s >" : "%s:  %s", SET_NAME[si(k)], lume_setting_choice(key, lume_setting(key)));
                    }
                }
                items[i] = labels[i];
            }
            drawMenu(snap, title, items, n, sel, ids[sel] != M_INTRO ? foot : introBios ? "Esquerda/direita muda   \xE2\x80\xA2   Vale na próxima vez que abrir o jogo"
                : "Para a abertura aparecer, coloque a BIOS original deste console em /data/lume/bios");
            redraw = false;
        }
        SDL_Delay(16);
    }
    if (snap) { memcpy(fb, snap, (size_t)FB_W * FB_H * 4); free(snap); }
    inputBlocked = true;
    return result;
}

// ------------------------------------------------------------------ rodar o jogo
// ------------------------------------------------------------------ jogo da rede: baixa para o cache e abre
// Cache em /data/lume-retro/netcache/<console>/<hash da pasta no servidor>/<arquivo>. Os arquivos que
// o jogo cita (faixas .bin de um .cue, discos de um .m3u, BIOS do fliperama) vão para a mesma pasta.
struct DlCtx { int timeoutMs; FILE* f; long long got, total; uint32_t lastDraw, t0; const char* title; const char* what; bool cancel, writeErr; int status; };
static int dlHeaders(void* u, int st, long long cl) { DlCtx& d = *(DlCtx*)u; d.status = st; d.total = cl > 0 ? cl : 0; return 0; }
static void dlDraw(DlCtx& d) {
    char sub[240]; double mb = d.got / 1048576.0, el = (SDL_GetTicks() - d.t0) / 1000.0, sp = el > 0.3 ? mb / el : 0;
    if (d.total > 0) snprintf(sub, sizeof sub, "%s  \xE2\x80\xA2  %d%%  \xE2\x80\xA2  %.0f de %.0f MB  \xE2\x80\xA2  %.1f MB/s  \xE2\x80\xA2  Bola cancela", d.what, (int)(d.got * 100 / d.total), mb, d.total / 1048576.0, sp);
    else snprintf(sub, sizeof sub, "%s  \xE2\x80\xA2  %.0f MB  \xE2\x80\xA2  %.1f MB/s  \xE2\x80\xA2  Bola cancela", d.what, mb, sp);
    lume_draw_loading(d.title, sub); presentFn();
}
static int dlData(void* u, const unsigned char* b, size_t n) {
    DlCtx& d = *(DlCtx*)u;
    if (fwrite(b, 1, n, d.f) != n) { d.writeErr = true; return 1; }
    d.got += (long long)n;
    uint32_t now = SDL_GetTicks();
    if (now - d.lastDraw > 150) {
        d.lastDraw = now; dlDraw(d);
        pollPads(); if (ps[0].raw & ORBIS_PAD_BUTTON_CIRCLE) { d.cancel = true; return 1; }
    }
    return 0;
}
// 0 = ok, 1 = cancelado pelo usuário, 2 = erro (err explica)
static int netDownload(const char* url, const char* path, const char* title, const char* what, char* err, int errLen) {
    if (pads[0] < 0) pads[0] = padMain;
    char part[700]; snprintf(part, sizeof part, "%s.part", path);
    DlCtx d; memset(&d, 0, sizeof d); d.timeoutMs = 8000;
    d.f = fopen(part, "wb");
    if (!d.f) { snprintf(err, errLen, "Não deu para gravar no PS4 (sem espaço?)"); return 2; }
    d.t0 = d.lastDraw = SDL_GetTicks(); d.title = title; d.what = what; dlDraw(d);
    LumeNet n = netBase; n.user = &d; n.onHeaders = dlHeaders; n.onData = dlData; n.extraHeaders = netAuthHdr;
    char why[200] = ""; int r = lume_https_get(url, &n, why, sizeof why);
    fclose(d.f);
    // O parcial é o checkpoint: cancelamento e erro nunca o removem.
    if (d.cancel) { return 1; }
    if (d.writeErr) { snprintf(err, errLen, "Sem espaço no PS4 para este jogo"); return 2; }
    if (r < 200 || r >= 300 || (d.total > 0 && d.got != d.total)) {
        if (r == 401 || r == 403) snprintf(err, errLen, "O servidor recusou o usuário/senha do rede.txt");
        else if (r == 404) snprintf(err, errLen, "O arquivo não está mais no servidor (atualize a biblioteca)");
        else if (why[0]) snprintf(err, errLen, "Não deu para baixar do servidor: %s", why);
        else snprintf(err, errLen, "Não deu para baixar do servidor (HTTP %d)", r);
        return 2;
    }
    remove(path);
    if (rename(part, path) != 0) { snprintf(err, errLen, "Não deu para gravar no PS4; parcial preservado"); return 2; }
    printf("[retro] baixado da rede: %s (%lld bytes)\n", path, d.got);
    return 0;
}
static bool fileHas(const char* p) { struct stat st; return stat(p, &st) == 0 && st.st_size > 0; }
// Arquivos citados por um .cue (FILE "x.bin" BINARY) ou .m3u (uma linha por disco).
static int listRefs(const char* path, bool cue, char refs[][256], int max) {
    size_t len = 0; char* t = (char*)readAll(path, &len, 1 << 20); if (!t) return 0;
    t = (char*)realloc(t, len + 1); t[len] = 0; int n = 0;
    for (char* line = strtok(t, "\r\n"); line && n < max; line = strtok(nullptr, "\r\n")) {
        while (*line == ' ' || *line == '\t') line++;
        if (cue) {
            if (strncasecmp(line, "FILE", 4) != 0) continue;
            char* p = line + 4; while (*p == ' ') p++;
            char name[256]; int k = 0;
            if (*p == '"') { p++; while (*p && *p != '"' && k < 255) name[k++] = *p++; }
            else { char* last = strrchr(p, ' '); while (*p && p != last && k < 255) name[k++] = *p++; }
            name[k] = 0; if (name[0]) snprintf(refs[n++], 256, "%s", name);
        } else if (line[0] && line[0] != '#') snprintf(refs[n++], 256, "%s", line);
    }
    free(t); return n;
}
// Mantém o cache abaixo de ~20 GB apagando os arquivos mais antigos.
static void netCacheTrim() {
    struct F { char path[600]; long long size; time_t mt; };
    F* fs = (F*)malloc(sizeof(F) * 4000); int nf = 0; long long total = 0;
    DIR* d1 = opendir(NET_CACHE); if (!d1) { free(fs); return; }
    struct dirent* a;
    while ((a = readdir(d1)) != nullptr && nf < 4000) {
        if (a->d_name[0] == '.') continue; char p1[300]; snprintf(p1, sizeof p1, NET_CACHE "/%s", a->d_name);
        DIR* d2 = opendir(p1); if (!d2) continue; struct dirent* b;
        while ((b = readdir(d2)) != nullptr && nf < 4000) {
            if (b->d_name[0] == '.') continue; char p2[400]; snprintf(p2, sizeof p2, "%s/%s", p1, b->d_name);
            DIR* d3 = opendir(p2); if (!d3) continue; struct dirent* c;
            while ((c = readdir(d3)) != nullptr && nf < 4000) {
                if (c->d_name[0] == '.') continue; F& f = fs[nf]; snprintf(f.path, sizeof f.path, "%s/%s", p2, c->d_name);
                struct stat st; if (stat(f.path, &st) != 0 || S_ISDIR(st.st_mode)) continue;
                f.size = st.st_size; f.mt = st.st_mtime; total += f.size; nf++;
            }
            closedir(d3);
        }
        closedir(d2);
    }
    closedir(d1);
    const long long LIMIT = 24LL << 30, TARGET = 20LL << 30;
    if (total > LIMIT) {
        for (int i = 1; i < nf; i++) { F v = fs[i]; int j = i - 1; while (j >= 0 && fs[j].mt > v.mt) { fs[j + 1] = fs[j]; j--; } fs[j + 1] = v; }
        for (int i = 0; i < nf && total > TARGET; i++) { if (remove(fs[i].path) == 0) { total -= fs[i].size; printf("[retro] cache da rede: apagado %s\n", fs[i].path); } }
    }
    free(fs);
}
// Garante o jogo (e o que ele cita) no cache; devolve o caminho local em out.
static int netEnsure(int sys, const char* url, const char* title, char* out, int outLen, char* err, int errLen) {
    const char* slash = strrchr(url, '/'); if (!slash) { snprintf(err, errLen, "Endereço inválido"); return 2; }
    char dirUrl[900]; int dl = (int)(slash - url) + 1; if (dl > (int)sizeof dirUrl - 1) dl = sizeof dirUrl - 1; memcpy(dirUrl, url, dl); dirUrl[dl] = 0;
    char file[300]; urlDecode(slash + 1, file, sizeof file);
    uint32_t h = 2166136261u; for (const char* p = dirUrl; *p; p++) { h ^= (uint8_t)*p; h *= 16777619u; }
    char dir[400]; snprintf(dir, sizeof dir, NET_CACHE "/%s/%08x", SYSTEMS[sys].folder, h); mkdirs(dir);
    snprintf(out, outLen, "%s/%s", dir, file);
    long long want = 0;
    if (netMtx) { SDL_LockMutex(netMtx); for (int i = 0; i < netCur.n; i++) if (!strcmp(netCur.v[i].url, url)) { want = netCur.v[i].size; break; } SDL_UnlockMutex(netMtx); }
    struct stat st; bool have = stat(out, &st) == 0 && st.st_size > 0 && (want <= 0 || st.st_size == want);
    if (!have) { int r = netDownload(url, out, title, "Baixando do servidor", err, errLen); if (r) return r; }
    const char* e = extOf(file);
    bool isCue = !strcasecmp(e, "cue"), isM3u = !strcasecmp(e, "m3u");
    if (isCue || isM3u) {
        char (*refs)[256] = (char (*)[256])malloc(256 * 64); int nr = listRefs(out, isCue, refs, 64);
        for (int i = 0; i < nr; i++) {
            char lp[700], enc[700], ru[1600], what[80]; snprintf(lp, sizeof lp, "%s/%s", dir, refs[i]);
            if (!fileHas(lp)) {
                urlEncodePath(refs[i], enc, sizeof enc); snprintf(ru, sizeof ru, "%s%s", dirUrl, enc);
                snprintf(what, sizeof what, isCue ? "Baixando a faixa %d de %d" : "Baixando o disco %d de %d", i + 1, nr);
                int r = netDownload(ru, lp, title, what, err, errLen); if (r) { free(refs); return r; }
            }
            if (isM3u && !strcasecmp(extOf(refs[i]), "cue")) { // disco em .cue dentro do .m3u: as faixas dele também
                char (*sub)[256] = (char (*)[256])malloc(256 * 64); int ns = listRefs(lp, true, sub, 64);
                for (int k = 0; k < ns; k++) {
                    char lp2[700], enc2[700], ru2[1600]; snprintf(lp2, sizeof lp2, "%s/%s", dir, sub[k]);
                    if (fileHas(lp2)) continue;
                    urlEncodePath(sub[k], enc2, sizeof enc2); snprintf(ru2, sizeof ru2, "%s%s", dirUrl, enc2);
                    int r = netDownload(ru2, lp2, title, "Baixando as faixas do disco", err, errLen); if (r) { free(sub); free(refs); return r; }
                }
                free(sub);
            }
        }
        free(refs);
    }
    if ((SYSTEMS[sys].flags & SF_ARCADE) && netMtx) { // BIOS do fliperama (neogeo.zip...) ao lado do jogo
        SDL_LockMutex(netMtx); int nb = nNetBios; char names[24][64]; memcpy(names, netBiosNames, sizeof names); char bdir[900]; snprintf(bdir, sizeof bdir, "%s", netArcadeDirCur); SDL_UnlockMutex(netMtx);
        for (int i = 0; i < nb; i++) {
            char lp[700], enc[200], ru[1200]; snprintf(lp, sizeof lp, "%s/%s", dir, names[i]);
            if (fileHas(lp)) continue;
            urlEncodePath(names[i], enc, sizeof enc); snprintf(ru, sizeof ru, "%s%s", bdir[0] ? bdir : dirUrl, enc);
            int r = netDownload(ru, lp, title, "Baixando a BIOS do fliperama", err, errLen); if (r == 1) return 1;
        }
    }
    netCacheTrim();
    return 0;
}

// ------------------------------------------------------------------ emulador em thread própria
// O emulador roda na thread "lume-emu" e nunca espera a TV: desenha num de 3 buffers e "publica" o
// quadro. A thread PRINCIPAL é a única que fala com a tela (SDL_UpdateWindowSurface) — durante o jogo,
// no menu de pausa e no resto do app. (Na 1.2.0/1.2.1 a tela era atualizada por outra thread e o menu
// de pausa travava ao voltar a atualizar pela principal.)
static SDL_mutex* presMtx = nullptr;
static volatile uint32_t presCount = 0; static volatile uint64_t presTicks = 0;
static volatile int emuMenuReq = 0, emuExit = 0, emuDone = 0; static volatile bool emuHaveAudio = false;
// Tela de vídeo: escrevemos direto na memória da SDL window surface quando ela é ARGB 1920x1080
// (o normal); senão, num buffer próprio que é copiado (stage), como antes.
static uint32_t* stage = nullptr; static SDL_Surface* stageSurf = nullptr;
static uint64_t lastUpdateTicks = 0;              // tempo do SDL_UpdateWindowSurface (vsync?)
static void* surfSeen[6]; static int nSurfSeen = 0;   // cada memória de tela tem seu bit de "limpar bordas"
static int surfBit(void* p) {
    for (int i = 0; i < nSurfSeen; i++) if (surfSeen[i] == p) return 1 << i;
    if (nSurfSeen == 6) { nSurfSeen = 0; clearMask = 0xFF; }
    surfSeen[nSurfSeen] = p; clearMask |= 1 << nSurfSeen; return 1 << nSurfSeen++;
}
static bool presBuffers() {
    for (int i = 0; i < 3; i++) { cv[i].w = cv[i].h = 0; }
    if (!presMtx) presMtx = SDL_CreateMutex();
    cvRender = 0; cvReady = -1; cvShown = -1; presCount = 0; presTicks = 0; nSurfSeen = 0; clearMask = 0xFF;
    return presMtx != nullptr;
}
// (thread do emulador) quadro convertido em cv[cvRender]: entrega à principal e passa a usar um livre
static void presenterPublish() {
    SDL_LockMutex(presMtx);
    __atomic_store_n(&cvReady, cvRender, __ATOMIC_RELEASE);
    int next = 0; while (next == cvReady || next == cvShown) next++;
    cvRender = next;
    SDL_UnlockMutex(presMtx);
}
// aviso curto (OSD) por cima da imagem: desenha no framebuffer da interface e copia só aquele pedaço
static void osdOnTarget(uint32_t* dst, int stride) {
    uint32_t* fb = lume_framebuffer(); const int rx = FB_W - 980, ry = 24, rw = 980, rh = 96;
    for (int y = ry; y < ry + rh; y++) memcpy(fb + y * FB_W + rx, dst + (size_t)y * stride + rx, rw * 4);
    lume_draw_osd(osdText);
    for (int y = ry; y < ry + rh; y++) memcpy(dst + (size_t)y * stride + rx, fb + y * FB_W + rx, rw * 4);
}
// ---- contador na tela (Configurações > "Contador na tela": 1 = FPS, 2 = FPS e temperatura)
static uint32_t emuFramesNow();
static volatile uint32_t skipTotal = 0;               // quadros não desenhados (thread do emulador)
static char hudL1[96], hudL2[96]; static int hudPrevMode = 0;
static uint32_t hudT0 = 0, hudPres = 0, hudEmu0 = 0, hudSkip0 = 0, hudTempT = 0;
static void hudReset() { hudT0 = SDL_GetTicks(); hudPres = 0; hudEmu0 = emuFramesNow(); hudSkip0 = skipTotal; hudTempT = 0; hudL1[0] = hudL2[0] = 0; }
static void hudUpdate(int mode) {   // textos do contador (1x por segundo)
    uint32_t now = SDL_GetTicks(); hudPres++;
    if (!hudL1[0] || now - hudT0 >= 1000) {
        double dt = (now - hudT0) / 1000.0; if (dt <= 0) dt = 1;
        uint32_t ef = emuFramesNow();
        snprintf(hudL1, sizeof hudL1, "%.0f FPS  \xE2\x80\xA2  TV %.0f  \xE2\x80\xA2  %u pulados", (ef - hudEmu0) / dt, hudPres / dt, skipTotal - hudSkip0);
        hudT0 = now; hudPres = 0; hudEmu0 = ef; hudSkip0 = skipTotal;
    }
    if (mode == 2 && (!hudTempT || now - hudTempT >= 2000)) { readTemps(); tempText(hudL2, sizeof hudL2); hudTempT = now; }
}
static void hudOnTarget(uint32_t* dst, int stride, int mode) {
    hudUpdate(mode);
    uint32_t* fb = lume_framebuffer(); const int rx = 24, ry = 20, rw = 760, rh = 130;
    for (int y = ry; y < ry + rh; y++) memcpy(fb + y * FB_W + rx, dst + (size_t)y * stride + rx, rw * 4);
    lume_draw_hud(hudL1, mode == 2 ? hudL2 : "");
    for (int y = ry; y < ry + rh; y++) memcpy(dst + (size_t)y * stride + rx, fb + y * FB_W + rx, rw * 4);
}
#ifdef LUME_LINUX
// ---- a placa de vídeo amplia e mostra o quadro (lume_linux_gpu.h). Falhou uma vez: o processador assume.
static LumeGpu gpu; static bool gpuFalhou = false; static char gpuTxt[2][256];
static SDL_Renderer* gpuRenderer() {
    SDL_Renderer* r = gpuFalhou || !gameWin ? nullptr : SDL_GetRenderer(gameWin); SDL_RendererInfo i;
    return r && SDL_GetRendererInfo(r, &i) == 0 && (i.flags & SDL_RENDERER_ACCELERATED) && (i.flags & SDL_RENDERER_TARGETTEXTURE) ? r : nullptr;
}
// aviso (0) e contador (1): só redesenha quando o texto muda
static bool gpuCamada(int i, const char* a, const char* b, int rx, int ry, int rw, int rh, SDL_Rect tela) {
    char t[256]; snprintf(t, sizeof t, "%s\n%s", a, b);
    uint32_t* px = nullptr; bool ok = true;
    if (!gpu.camada[i] || strcmp(t, gpuTxt[i])) {
        uint32_t* fb = lume_framebuffer(); size_t n = (size_t)rw * rh; px = (uint32_t*)malloc(n * 2 * 4); if (!px) return false;
        for (int k = 0; k < 2; k++) {   // sobre preto e sobre branco
            for (int y = 0; y < rh; y++) for (int x = 0; x < rw; x++) fb[(size_t)(ry + y) * FB_W + rx + x] = k ? 0xFFFFFFFFu : 0xFF000000u;
            if (i) lume_draw_hud(a, b); else lume_draw_osd(a);
            for (int y = 0; y < rh; y++) memcpy(px + n * k + (size_t)y * rw, fb + (size_t)(ry + y) * FB_W + rx, (size_t)rw * 4);
        }
        lume_gpu_transparencia(px, px + n, (int)n);
        snprintf(gpuTxt[i], sizeof gpuTxt[i], "%s", t);
    }
    SDL_Rect d = {tela.x + rx * tela.w / FB_W, tela.y + ry * tela.h / FB_H, rw * tela.w / FB_W, rh * tela.h / FB_H};
    ok = lume_gpu_camada(&gpu, i, px, rw, rh, d); free(px);
    return ok;
}
static bool presentGpu(int idx) {
    SDL_Renderer* r = gpuRenderer(); if (!r) return false;
    const ConvBuf& c = cv[idx]; if (!c.px || !c.w || !c.h) return true;
    uint64_t t0 = SDL_GetPerformanceCounter();
    int W = 0, H = 0; SDL_GetRendererOutputSize(r, &W, &H);
    SDL_Rect d; lume_imagem_rect(W, H, (int)c.h, c.aspect, lume_setting("scale"), &d.x, &d.y, &d.w, &d.h);
    SDL_Rect tela = lume_linux_fit(FB_W, FB_H, W, H);
    bool ok = lume_gpu_jogo(&gpu, r, c.px, (int)c.w, (int)c.h, d, lume_setting("smooth"), lume_setting("scanlines"));
    if (ok && osdUntil) { if (SDL_GetTicks() < osdUntil) ok = gpuCamada(0, osdText, "", FB_W - 980, 24, 980, 96, tela); else osdUntil = 0; }
    int hud = lume_setting("hud");
    if (hud != hudPrevMode) { if (!hudPrevMode) hudReset(); hudPrevMode = hud; }
    if (ok && hud) { hudUpdate(hud); ok = gpuCamada(1, hudL1, hud == 2 ? hudL2 : "", 24, 20, 760, 130, tela); }
    if (!ok) { printf("[retro] placa de video: %s; a imagem volta para o processador\n", SDL_GetError()); gpuFalhou = true; lastDw = -1; poolStart(); return false; }
    lume_gpu_foto(r);
    lume_remoto_quadro(c.px, (int)c.w, (int)c.h, (int)c.w * 4, W, H, d.x, d.y, d.w, d.h, lume_setting("smooth") == 1);
    uint64_t u0 = SDL_GetPerformanceCounter(); perfScale += u0 - t0;
    SDL_RenderPresent(r);
    uint64_t u1 = SDL_GetPerformanceCounter(); lastUpdateTicks = u1 - u0;
    presTicks += u1 - t0; presCount++;
    return true;
}
#endif
// (thread principal) escala o quadro idx na tela e mostra
static void presentBuffer(int idx) {
#ifdef LUME_LINUX
    if (presentGpu(idx)) return;
#endif
    uint64_t t0 = SDL_GetPerformanceCounter();
    SDL_Surface* ws = SDL_GetWindowSurface(gameWin);
    if (!ws) return;
    bool direct = ws->w == FB_W && ws->h == FB_H && ws->format && ws->format->BytesPerPixel == 4 &&
                  ws->format->Rmask == 0x00FF0000 && ws->format->Gmask == 0x0000FF00 && ws->format->Bmask == 0x000000FF;
    uint32_t* dst; int stride;
    if (direct) {
        if (SDL_MUSTLOCK(ws)) SDL_LockSurface(ws);
        dst = (uint32_t*)ws->pixels; stride = ws->pitch / 4;
    } else {
        if (!stage) {
            stage = (uint32_t*)malloc((size_t)FB_W * FB_H * 4);
            if (stage) { stageSurf = SDL_CreateRGBSurfaceFrom(stage, FB_W, FB_H, 32, FB_W * 4, 0x00FF0000, 0x0000FF00, 0x000000FF, 0); if (stageSurf) SDL_SetSurfaceBlendMode(stageSurf, SDL_BLENDMODE_NONE); }
            if (!stage || !stageSurf) return;
        }
        dst = stage; stride = FB_W;
    }
    scaleTo(cv[idx], dst, stride, surfBit(dst));
    if (osdUntil) {
        if (SDL_GetTicks() < osdUntil) osdOnTarget(dst, stride);
        else { osdUntil = 0; lastDw = -1; } // some com o aviso: redesenha bordas
    }
    { int hud = lume_setting("hud");
      if (hud != hudPrevMode) { if (!hudPrevMode) hudReset(); hudPrevMode = hud; lastDw = -1; } // desligou: limpa o canto no próximo quadro
      if (hud) hudOnTarget(dst, stride, hud); }
    if (direct) { if (SDL_MUSTLOCK(ws)) SDL_UnlockSurface(ws); }
#ifdef LUME_LINUX
    else lume_linux_blit(stageSurf, ws);   // tela de qualquer tamanho (linux/app)
    lume_remoto_quadro(dst, FB_W, FB_H, stride * 4, FB_W, FB_H, 0, 0, FB_W, FB_H, 1);
#else
    else SDL_BlitSurface(stageSurf, nullptr, ws, nullptr);
#endif
    uint64_t u0 = SDL_GetPerformanceCounter();
    SDL_UpdateWindowSurface(gameWin);
    uint64_t u1 = SDL_GetPerformanceCounter(); lastUpdateTicks = u1 - u0;
    presTicks += u1 - t0; presCount++;
}
// Compasso (jogos de ~60 Hz): a thread principal libera UM quadro do emulador por quadro mostrado na
// tela (emuGrant), e o som se ajusta sozinho (pushAudio). Sem isso, o emulador seguia o relógio do som e
// a tela o do vídeo; a diferença entre os dois fazia quadros repetirem/sumirem ("não fica liso").
// Jogos PAL (50 Hz) não casam com a tela: continuam no ritmo do som (emuLockstep = false).
static volatile int emuGrant = 0; static volatile uint32_t emuFrames = 0;
static uint32_t emuFramesNow() { return __atomic_load_n(&emuFrames, __ATOMIC_ACQUIRE); }
static int emuThreadMain(void*) {
    uint64_t freq = SDL_GetPerformanceFrequency(), next = SDL_GetPerformanceCounter();
    uint32_t lastSram = SDL_GetTicks(), touchSince = 0;
    // medição (aparece no log a cada 2 s)
    uint64_t pRun = 0, pPresent = 0, pWait = 0; int nRun = 0, nShown = 0, nSkip = 0, skipRun = 0, semSom = 0; uint32_t perfT0 = SDL_GetTicks();
    perfVideo = 0; perfScale = 0;
    setThreadPrio("do emulador", 320); // acima das threads do app (downloads, capas, rede)
#ifdef LUME_LINUX
    // emulador com placa de vídeo: o contexto passa a ser desta thread (é ela que chama retro_run)
    if (!lume_gl_thread_inicio(av.geometry.max_width, av.geometry.max_height)) {
        printf("[gl] %s\n", lume_gl_erro());
        snprintf(osdText, sizeof osdText, "Placa de vídeo: %s", lume_gl_erro()); osdUntil = SDL_GetTicks() + 5000;
        emuExit = 1;
    }
#endif
    while (!emuExit) {
        pollPads();
        uint32_t b0 = ps[0].raw;
        if (inputBlocked && !(b0 & (ORBIS_PAD_BUTTON_CROSS | ORBIS_PAD_BUTTON_CIRCLE | ORBIS_PAD_BUTTON_TOUCH_PAD | ORBIS_PAD_BUTTON_L3 | ORBIS_PAD_BUTTON_R3))) inputBlocked = false;
        bool menu = (b0 & ORBIS_PAD_BUTTON_L3) && (b0 & ORBIS_PAD_BUTTON_R3);
        if (b0 & ORBIS_PAD_BUTTON_TOUCH_PAD) { if (!touchSince) touchSince = SDL_GetTicks(); else if (SDL_GetTicks() - touchSince > 1000) menu = true; } else touchSince = 0;
        if (menu && !inputBlocked) {
            // pede o menu à thread principal e fica parada até ela terminar
            touchSince = 0;
            __atomic_store_n(&emuMenuReq, 1, __ATOMIC_RELEASE);
            while (__atomic_load_n(&emuMenuReq, __ATOMIC_ACQUIRE) && !emuExit) sceKernelUsleep(1000);
            next = SDL_GetPerformanceCounter();
            continue;
        }
        if (wantExit) break;

        // compasso: espera a tela liberar o próximo quadro
        uint64_t tw0 = SDL_GetPerformanceCounter();
        if (emuLockstep) {
            // checagem rápida em memória (as esperas do SDL demoram dezenas de ms para acordar no PS4)
            while (!__atomic_exchange_n(&emuGrant, 0, __ATOMIC_ACQ_REL) && !emuExit && !emuMenuReq && emuLockstep) sceKernelUsleep(100);
            if (emuExit) break;
        }
        pWait += SDL_GetPerformanceCounter() - tw0;

        // frameskip automático: som quase acabando = jogo atrasado; roda sem desenhar (no máximo 3 seguidos)
        // (jogo em silêncio não conta como atraso: ver lume_pulo.h)
        skipVideo = lume_pular_quadro(emuHaveAudio, ringFill(), semSom, skipRun);
        if (skipVideo) { skipRun++; nSkip++; __atomic_add_fetch(&skipTotal, 1, __ATOMIC_RELAXED); } else skipRun = 0;

        if (audioStatusCb) { // frameskip "auto" dos cores: ocupação da fila de som (alvo ~2400 quadros = 100%)
            uint32_t fill = ringFill(); unsigned occ = fill >= 4800 ? 100 : fill * 100 / 4800;
            audioStatusCb(emuHaveAudio, occ, emuHaveAudio && fill < 1000);
        }
        uint64_t t0 = SDL_GetPerformanceCounter();
        uint32_t somAntes = rHead;
        C->run();
        if (rHead != somAntes) semSom = 0; else if (semSom < LUME_PULO_SILENCIO) semSom++;
        uint64_t t1 = SDL_GetPerformanceCounter(); pRun += t1 - t0; nRun++;

        if (frameReady) { // (o aviso OSD é desenhado pela principal, ao mostrar)
            presenterPublish();
            frameReady = false; nShown++;
        }
        // avisa a principal que este quadro terminou (mesmo sem imagem nova: quadro repetido)
        __atomic_add_fetch(&emuFrames, 1, __ATOMIC_ACQ_REL);
        uint64_t t2 = SDL_GetPerformanceCounter(); pPresent += t2 - t1;
        if (!emuLockstep) { // PAL ou sem compasso: ritmo pelo áudio (anel cheio = espera); sem áudio, pelo relógio
            if (emuHaveAudio) { int guard = 0; while (ringFill() > AUDIO_TARGET + 2400 && guard++ < 100) SDL_Delay(1); }
            // jogo em silêncio não enche a fila de som: o relógio segura (lume_ritmo.h)
            uint64_t falta = lume_ritmo_espera(&next, SDL_GetPerformanceCounter(), freq, emuFps, !emuHaveAudio || semSom >= LUME_PULO_SILENCIO);
            if (falta) SDL_Delay((uint32_t)(falta * 1000 / freq));
            pWait += SDL_GetPerformanceCounter() - t2;
        }
        if (SDL_GetTicks() - perfT0 >= 2000) {
            double ms = 1000.0 / freq, el = (SDL_GetTicks() - perfT0) / 1000.0;
            uint32_t pc = presCount; uint64_t pt = presTicks, psc = perfScale; presCount = 0; presTicks = 0; perfScale = 0;
            printf("[retro] %.0f quadros/s do jogo, %.0f desenhados/s, %.0f na TV/s (%.1f ms cada, escala %.1f ms), %d pulados | por quadro: emulador %.1f ms, conversao %.1f ms, entrega %.1f ms, espera %.1f ms | som %u\n",
                   nRun / el, nShown / el, pc / el, pc ? pt * ms / pc : 0.0, pc ? psc * ms / pc : 0.0, nSkip,
                   nRun ? (pRun - perfVideo) * ms / nRun : 0, nShown ? perfVideo * ms / nShown : 0,
                   nShown ? pPresent * ms / nShown : 0, nRun ? pWait * ms / nRun : 0, ringFill());
            { static uint32_t lastUnder = 0; uint32_t u = underruns; if (u != lastUnder) { printf("[retro] som: a fila secou %u vez(es) nos ultimos 2 s\n", u - lastUnder); lastUnder = u; } }
            pRun = pPresent = pWait = perfVideo = 0; nRun = nShown = nSkip = 0; perfT0 = SDL_GetTicks();
        }
        if (SDL_GetTicks() - lastSram > 10000) { sramSave(false); lastSram = SDL_GetTicks(); }
        { static uint32_t lastPadScan = 0; if (SDL_GetTicks() - lastPadScan > 3000) { lastPadScan = SDL_GetTicks(); openExtraPads(); mtapAuto(); } }
    }
#ifdef LUME_LINUX
    lume_gl_thread_fim();   // solta o contexto: a principal fecha o jogo com ele
#endif
    SDL_LockMutex(presMtx); emuDone = 1; SDL_UnlockMutex(presMtx);
    return 0;
}

uint32_t lume_retro_last_buttons(void) { return lastRaw; }

const char* lume_retro_play(int game) {
    static char err[200];
    int sys = lume_game_sys(game);
    if (sys < 0) return "Este item não é um jogo da biblioteca";
    const SysDef& S = SYSTEMS[sys];
#ifdef LUME_LINUX
    unloadCores();
#endif
    // o emulador é um módulo separado: carrega na primeira vez que um jogo deste console abre (no Linux, a cada jogo)
    if (!MODS[S.core].ok) { lume_draw_loading(lume_game_title(game), "Preparando o emulador\xE2\x80\xA6"); presentFn(); }
    if (const char* le = loadCore(S.core)) return le;
    C = &CORES[S.core];
    curSys = sys;
    mtapKind = lume_jog_tipo(MODS[S.core].file, S.folder); mtapPorts = lume_jog_portas(MODS[S.core].file);
    mtapMode = 0; mtapUserSet = false;   // antes do init: o core já pergunta pelo adaptador
    const char* path = lume_game_path(game);
    const char* title = lume_game_title(game);

    // jogo do servidor: baixa (ou usa o cache) antes de abrir
    static char cached[700];
    if (!strncmp(path, "http://", 7) || !strncmp(path, "https://", 8)) {
        if (!netBaseOk) return "A rede do Lume não está pronta";
        int r = netEnsure(sys, path, title, cached, sizeof cached, err, sizeof err);
        if (r == 1) return "Download cancelado";
        if (r) return err;
        path = cached;
    }

    lume_draw_loading(title, lume_sys_name(sys)); presentFn();

    // pastas e nomes de arquivo (saves por console)
    char base[256]; baseName(path, base, sizeof base);
    if (!strncmp(path, "builtin:", 8)) snprintf(base, sizeof base, "%s", S.folder); // jogo que vem no core
    snprintf(sysDir, sizeof sysDir, BIOS_DIR);
    snprintf(saveDir, sizeof saveDir, SAVE_DIR "/%s", S.folder); mkdirs(saveDir);
    botoesLoad(); lume_bt_conkey(S.folder, curCon); curConName = lume_sys_name(sys); botoesApply(); // botões deste console
    char stDir[260]; snprintf(stDir, sizeof stDir, STATE_DIR "/%s", S.folder); mkdirs(stDir);
    lume_save_caminho(saveDir, base, S.flags & SF_CUE, savePath, sizeof savePath);
    snprintf(stateBase, sizeof stateBase, "%s/%s", stDir, base);

    // estado limpo para este core
    nOpts = 0; optsUpdated = optsChanged = false; introFixo[0] = 0; lastMode = -1;
    { char cn[64]; int k = 0; for (const char* p = C->name; *p && k < 63; p++) cn[k++] = ((*p >= 'a' && *p <= 'z') || (*p >= 'A' && *p <= 'Z') || (*p >= '0' && *p <= '9')) ? *p : '_'; cn[k] = 0;
      snprintf(optsFile, sizeof optsFile, OPTS_DIR "/%s%s.txt", cn, !strcmp(S.folder, "msx") ? "-msx" : ""); }   // MSX e MSX2: mesmo emulador, modos diferentes
    rotation = 0; audioStatusCb = nullptr; pixfmt = RETRO_PIXEL_FORMAT_0RGB1555; buildLut(pixfmt); hasDisk = false; memset(&diskCb, 0, sizeof diskCb);
    coreFaltaBios = false; stateSlot = 1; wantExit = false; frameReady = false; osdUntil = 0; lastDw = -1; inputBlocked = true; // espera soltar o botão que abriu o jogo
    memset(&av, 0, sizeof av);
#ifdef LUME_LINUX
    lume_gl_liberar();   // sobra de um jogo que não chegou a abrir (o emulador recusou depois do SET_HW_RENDER)
#endif

#ifdef LUME_LINUX
    // MSX sem BIOS: usa a C-BIOS, que é livre e vem na imagem (a original, se o usuário colocar, fica no lugar)
    if (!strcmp(S.folder, "msx") && !lume_console_tem(BIOS_DIR, "MSX.ROM")) {
        size_t n = 0; uint8_t* b = readAll("/app0/assets/bios-livre/MSX.ROM", &n, 1 << 20);
        if (b && writeAll(BIOS_DIR "/MSX.ROM", b, n)) printf("[retro] MSX: BIOS livre (C-BIOS) instalada\n");
        free(b);
    }
#endif
    C->set_environment(environment);
    C->init();
    C->set_video_refresh(videoRefresh);
    C->set_audio_sample(audioSample);
    C->set_audio_sample_batch(audioBatch);
    C->set_input_poll(inputPoll);
    C->set_input_state(inputState);

    retro_system_info si; memset(&si, 0, sizeof si); C->get_system_info(&si);
    printf("[retro] %s %s: %s\n", si.library_name ? si.library_name : C->name, si.library_version ? si.library_version : "", path);

    // conteúdo: zip de cartucho é aberto aqui; fliperama (MAME) usa o zip direto
    uint8_t* data = nullptr; size_t size = 0; char loadPath[512]; snprintf(loadPath, sizeof loadPath, "%s", path);
    bool noGame = !strncmp(path, "builtin:", 8);
    if (noGame && (S.flags & SF_BUNDLED)) { // jogo do PKG: extrai em /data/lume/bios/<core>/ (o core grava arquivos ali)
        char pak[160], dir[200]; snprintf(pak, sizeof pak, "/app0/assets/misc/%s.pak", S.folder); snprintf(dir, sizeof dir, BIOS_DIR "/%s", MODS[S.core].file);
        if (!bundleExtract(pak, dir, "Doukutsu.exe")) { C->deinit(); return "Não deu para preparar o jogo (sem espaço?)"; }
        snprintf(loadPath, sizeof loadPath, "%s/Doukutsu.exe", dir); noGame = false;
    }
    bool isZip = !noGame && !strcasecmp(extOf(path), "zip") && !(S.flags & SF_ARCADE);
    if (isZip) {
        size_t zl = 0; uint8_t* z = readAll(path, &zl, 256u << 20);
        char inner[256] = "";
        // extensões aceitas dentro do zip = as do console, sem "zip"
        data = z ? unzipFirst(z, zl, S.exts, &size, inner, sizeof inner) : nullptr;
        free(z);
        if (!data) { C->deinit(); return "Não deu para abrir o .zip (precisa ter a ROM dentro, sem senha)"; }
        snprintf(loadPath, sizeof loadPath, TMP_DIR "/%s", inner);
        if (si.need_fullpath && !writeAll(loadPath, data, size)) { free(data); C->deinit(); return "Sem espaço para extrair o .zip"; }
    } else if (!noGame && !si.need_fullpath) {
        data = readAll(path, &size, 512u << 20);
        if (!data) { C->deinit(); return "Não deu para ler o arquivo do jogo"; }
    }
    bool tmpRom = isZip && si.need_fullpath;   // cópia em TMP_DIR: apagada ao sair
    if (!noGame && lume_console_vira_a52(S.folder, loadPath)) {
        char a52[512]; snprintf(a52, sizeof a52, TMP_DIR "/%s.a52", base);
        if (!data) data = readAll(path, &size, 16u << 20);
        bool gravou = data && writeAll(a52, data, size);
        if (tmpRom) remove(loadPath);
        if (!gravou) { free(data); C->deinit(); return "Não deu para preparar o jogo (sem espaço?)"; }
        snprintf(loadPath, sizeof loadPath, "%s", a52); tmpRom = true;
    }
    retro_game_info gi; memset(&gi, 0, sizeof gi);
    gi.path = loadPath; gi.data = si.need_fullpath ? nullptr : data; gi.size = si.need_fullpath ? 0 : size;
    if (!C->load_game(noGame ? nullptr : &gi)) {
        free(data); C->deinit();
        lume_msg_falha(err, sizeof err, C->name, coreFaltaBios);
        return err;
    }
    if (jitState == 1 && !strcmp(MODS[S.core].file, "pcsx_rearmed")) { // PS1 com recompilador: marca a sessão
        FILE* s = fopen(JIT_SESSION, "wb"); if (s) { fputs("1\n", s); fclose(s); jitSession = true; }
    }
    C->get_system_av_info(&av);
    printf("[retro] %ux%u aspecto %.3f, %.2f fps, %.0f Hz\n", av.geometry.base_width, av.geometry.base_height, av.geometry.aspect_ratio, av.timing.fps, av.timing.sample_rate);
    for (int p = 0; p < mtapPorts; p++) C->set_controller_port_device((unsigned)p, RETRO_DEVICE_JOYPAD);
    sramLoad();
    openExtraPads();
    mtapAuto();
    bool haveAudio = audioStart();
    osd("Menu: L3 + R3 ou segure o touchpad");

    // O emulador roda na thread "lume-emu"; esta (principal) só mostra os quadros e cuida do menu.
    emuFps = av.timing.fps > 1 ? av.timing.fps : 60.0;
    emuHaveAudio = haveAudio;
    emuMenuReq = emuExit = emuDone = 0;
    if (!presBuffers()) { audioStop(); C->unload_game(); C->deinit(); free(data); return "Sem memória para a imagem do jogo"; }
#ifdef LUME_LINUX
    if (gpuRenderer()) printf("[retro] imagem ampliada pela placa de video\n"); else   // as threads de escala nem abrem
#endif
    poolStart();
    int mainPrio = -1; scePthreadGetprio(scePthreadSelf(), &mainPrio);
    setThreadPrio("principal (jogo)", 352);           // mostra os quadros: acima de downloads e capas
    { SDL_Surface* ws = gameWin ? SDL_GetWindowSurface(gameWin) : nullptr;
      if (ws) printf("[retro] tela de video: %dx%d formato %s\n", ws->w, ws->h, SDL_GetPixelFormatName(ws->format->format)); }
    // compasso com a tela para jogos de ~60 Hz (NTSC); PAL (50 Hz) segue o ritmo do som
    emuLockstep = emuFps > 55.0 && emuFps < 65.0;
    emuGrant = 1; emuFrames = 0;
    printf("[retro] ritmo: %s (%.3f fps)\n", emuLockstep ? "em compasso com a tela" : "pelo som", emuFps);
    SDL_Thread* emuThread = SDL_CreateThread(emuThreadMain, "lume-emu", nullptr);
    if (!emuThread) { audioStop(); C->unload_game(); C->deinit(); free(data); poolStop(); if (mainPrio > 0) scePthreadSetprio(scePthreadSelf(), mainPrio); return "Não deu para iniciar o emulador (thread)"; }
    uint64_t pfreq = SDL_GetPerformanceFrequency(), period = (uint64_t)(pfreq / emuFps), deadline = SDL_GetPerformanceCounter();
    double presentAvgMs = 0; uint32_t seenFrames = 0;
    uint32_t checkT0 = SDL_GetTicks() + 1500, checkFrames = 0; bool checked = !emuLockstep; // mede de 1,5 s a 3,5 s
    hudReset();
    for (;;) {
        // checagem rápida em memória (as esperas do SDL demoram dezenas de ms para acordar no PS4)
        while (!emuDone && !emuMenuReq && __atomic_load_n(&emuFrames, __ATOMIC_ACQUIRE) == seenFrames && __atomic_load_n(&cvReady, __ATOMIC_ACQUIRE) < 0) sceKernelUsleep(100);
        SDL_LockMutex(presMtx);
        uint32_t nowFrames = emuFrames;
        bool newFrame = nowFrames != seenFrames; if (SDL_GetTicks() >= checkT0) checkFrames += nowFrames - seenFrames; seenFrames = nowFrames;
        int idx = cvReady; if (idx >= 0) { cvShown = idx; cvReady = -1; }
        bool wantMenu = emuMenuReq != 0, done = emuDone != 0;
        SDL_UnlockMutex(presMtx);
        // libera já o próximo quadro: o emulador calcula enquanto a TV mostra este
        if (emuLockstep && newFrame && !wantMenu) __atomic_store_n(&emuGrant, 1, __ATOMIC_RELEASE);
        // proteção: se o compasso não sustentar ~60 quadros (medido de 1,5 s a 3,5 s, depois do aquecimento
        // do recompilador e da leitura do disco), volta ao ritmo pelo som
        if (!checked && SDL_GetTicks() >= checkT0 + 2000) {
            checked = true;
            double got = checkFrames * 1000.0 / (SDL_GetTicks() - checkT0);
            printf("[retro] compasso: %.1f quadros/s (tela %.1f ms por quadro)\n", got, presentAvgMs);
            if (got < emuFps * 0.92) { emuLockstep = false; __atomic_store_n(&emuGrant, 1, __ATOMIC_RELEASE); printf("[retro] ritmo: voltando ao ritmo pelo som\n"); }
        }
        SDL_PumpEvents();
#ifdef LUME_LINUX
        // killall lume (SIGTERM): sai do jogo pelo caminho normal (grava o save); o menu fecha o Lume em seguida
        if (lume_linux_fechar_pendente()) __atomic_store_n(&wantExit, true, __ATOMIC_RELEASE);
#endif
        if (idx >= 0) {
            presentBuffer(idx);
            double pm = lastUpdateTicks * 1000.0 / pfreq;   // só a entrega à TV (a escala não conta: vsync?)
            presentAvgMs = presentAvgMs * 0.9 + pm * 0.1;
        }
        // se a tela não segura o ritmo (sem vsync), o relógio segura: um quadro a cada 1/fps
        if (emuLockstep && newFrame && presentAvgMs < 8.0) {
            deadline += period;
            uint64_t now = SDL_GetPerformanceCounter();
            if (deadline > now) { uint64_t us = (deadline - now) * 1000000 / pfreq; if (us > 1500) sceKernelUsleep((uint32_t)(us - 1000)); while (SDL_GetPerformanceCounter() < deadline) {} }
            else if (now - deadline > period * 3) deadline = now; // atrasou muito: recomeça a contagem
        } else if (newFrame) deadline = SDL_GetPerformanceCounter();
        if (done) break;
        if (!wantMenu) continue;

        // menu de pausa (a thread do emulador está parada esperando)
        audioStop(); emuHaveAudio = false;
        lastDw = -1; scaleToFb();                      // no menu, o último quadro vai para o framebuffer da interface
        int r = pauseMenu(title);
        lastDw = -1;                                   // de volta à tela do jogo (limpa as bordas)
        if (r == M_EXIT) emuExit = 1;
        if (r == M_SAVE || r == M_LOAD) {
            char t[80]; bool ok = r == M_SAVE ? stateSave() : stateLoad();
            if (r == M_SAVE) snprintf(t, sizeof t, ok ? "Estado salvo no espaço %d" : "Não deu para salvar o estado (espaço %d)", stateSlot);
            else snprintf(t, sizeof t, ok ? "Estado do espaço %d carregado" : "Não deu para carregar o espaço %d", stateSlot);
            osd(t);
        }
        if (r == M_RESET) { C->reset(); osd("Jogo reiniciado"); }
        if (r == M_DISK) {
            unsigned nimg = diskCb.get_num_images(), di = (diskCb.get_image_index() + 1) % nimg;
            diskCb.set_eject_state(true); diskCb.set_image_index(di); diskCb.set_eject_state(false);
            char t[64]; snprintf(t, sizeof t, "Disco %u de %u", di + 1, nimg); osd(t);
        }
        if (r != M_EXIT) { haveAudio = audioStart(); emuHaveAudio = haveAudio; }
        __atomic_store_n(&emuGrant, 1, __ATOMIC_RELEASE); __atomic_store_n(&emuMenuReq, 0, __ATOMIC_RELEASE);
        deadline = SDL_GetPerformanceCounter();
    }
    SDL_WaitThread(emuThread, nullptr);

    audioStop();
    poolStop(); skipVideo = false;
    if (mainPrio > 0) scePthreadSetprio(scePthreadSelf(), mainPrio);
    sramSave(false);
#ifdef LUME_LINUX
    lume_gl_antes_de_fechar();   // o emulador solta os recursos de vídeo dele antes do unload_game
#endif
    C->unload_game();
    C->deinit();
#ifdef LUME_LINUX
    lume_gl_liberar();
#endif
    free(data);
    if (tmpRom) remove(loadPath);
    for (int i = 0; i < 3; i++) { free(cv[i].px); cv[i] = ConvBuf(); }
    if (stageSurf) { SDL_FreeSurface(stageSurf); stageSurf = nullptr; } free(stage); stage = nullptr;
    if (jitSession) { remove(JIT_SESSION); jitSession = false; }
    lume_invalidate();
    printf("[retro] jogo encerrado\n");
    return nullptr;
}
