// Consoles do Lume Retro (desktop). Os ids são os nomes das pastas, no mesmo padrão do PS4 (Batocera),
// para a nuvem e as fotos baterem: saves/<id>/<jogo>.srm.
//
// kind 'web'      → roda dentro do app (EmulatorJS 4.2.3, núcleos em app/retro/emulatorjs/cores).
// kind 'external' → abre um emulador de PC. Desde a 1.6.0 o Lume TRAZ PCSX2, RPCS3, Dolphin, Cemu, Azahar, Flycast e xemu
//                   (vendor/emuladores, lançamentos oficiais, sem alterações); a pessoa ainda pode escolher outro .exe.
//                   Switch: nenhum emulador incluído nem indicado. O Lume nunca baixa jogos nem BIOS/firmware.
//
// bios: arquivos procurados na pasta do console ou em <console>\bios. required=true: sem ele o jogo não abre.
const W=(id,short,name,maker,year,color,core,repo,ext,extra={})=>({id,kind:'web',label:short,short,name,maker,year:String(year),color,core,repo,ext,...extra});
const X=(id,short,name,maker,year,color,emulator,repo,ext,extra)=>({id,kind:'external',label:short,short,name,maker,year:String(year),color,core:'',emulator,repo,ext,...extra});

const CONSOLES=[
  // Nintendo
  W('nes','NES','Nintendo (NES)','Nintendo',1983,'#ff5c5c','fceumm','Nintendo_-_Nintendo_Entertainment_System',['nes','fds','unf','unif']),
  W('snes','SNES','Super Nintendo','Nintendo',1990,'#b08cff','snes9x','Nintendo_-_Super_Nintendo_Entertainment_System',['sfc','smc','fig','swc','bs']),
  W('n64','N64','Nintendo 64','Nintendo',1996,'#3cc878','mupen64plus_next','Nintendo_-_Nintendo_64',['n64','z64','v64']),
  W('gb','GB','Game Boy','Nintendo',1989,'#a0c85a','gambatte','Nintendo_-_Game_Boy',['gb']),
  W('gbc','GBC','Game Boy Color','Nintendo',1998,'#78dca0','gambatte','Nintendo_-_Game_Boy_Color',['gbc','gb']),
  W('gba','GBA','Game Boy Advance','Nintendo',2001,'#6e82ff','mgba','Nintendo_-_Game_Boy_Advance',['gba']),
  W('nds','DS','Nintendo DS','Nintendo',2004,'#c8ccd8','desmume2015','Nintendo_-_Nintendo_DS',['nds']),
  W('virtualboy','VB','Virtual Boy','Nintendo',1995,'#e63c3c','beetle_vb','Nintendo_-_Virtual_Boy',['vb','vboy']),
  // Sega
  W('megadrive','MD','Mega Drive / Genesis','Sega',1988,'#46a0ff','genesis_plus_gx','Sega_-_Mega_Drive_-_Genesis',['md','gen','smd','bin']),
  W('mastersystem','SMS','Master System','Sega',1985,'#ff785a','genesis_plus_gx','Sega_-_Master_System_-_Mark_III',['sms']),
  W('gamegear','GG','Game Gear','Sega',1990,'#50d2e6','genesis_plus_gx','Sega_-_Game_Gear',['gg']),
  W('sg1000','SG','SG-1000','Sega',1983,'#8ca0c8','genesis_plus_gx','Sega_-_SG-1000',['sg','sc']),
  W('segacd','MCD','Mega CD / Sega CD','Sega',1991,'#5a8ce6','genesis_plus_gx','Sega_-_Mega-CD_-_Sega_CD',['cue','chd','iso'],{bios:{files:['bios_CD_U.bin','bios_CD_E.bin','bios_CD_J.bin'],required:true}}),
  W('sega32x','32X','Sega 32X','Sega',1994,'#e65a78','picodrive','Sega_-_32X',['32x']),
  W('saturn','SAT','Sega Saturn','Sega',1994,'#8c96aa','yabause','Sega_-_Saturn',['cue','chd','iso'],{bios:{files:['saturn_bios.bin'],required:false}}),
  // Sony
  W('ps1','PS1','PlayStation','Sony',1994,'#ffbc54','pcsx_rearmed','Sony_-_PlayStation',['chd','pbp','iso','bin','img'],{bios:{files:['scph5501.bin','scph1001.bin','scph7001.bin','scph5500.bin','scph5502.bin','scph101.bin'],required:false}}),
  W('psp','PSP','PlayStation Portable','Sony',2004,'#9aa6c8','ppsspp','Sony_-_PlayStation_Portable',['iso','cso','pbp'],{threads:true}),
  // NEC
  W('pcengine','PCE','PC Engine / TurboGrafx','NEC',1987,'#f0645a','mednafen_pce','NEC_-_PC_Engine_-_TurboGrafx_16',['pce']),
  W('pcenginecd','PCECD','PC Engine CD','NEC',1988,'#d2505a','mednafen_pce','NEC_-_PC_Engine_CD_-_TurboGrafx-CD',['cue','chd'],{bios:{files:['syscard3.pce'],required:true}}),
  W('supergrafx','SGX','SuperGrafx','NEC',1989,'#c8648c','mednafen_pce','NEC_-_PC_Engine_SuperGrafx',['sgx']),
  W('pcfx','PCFX','PC-FX','NEC',1994,'#d28cdc','mednafen_pcfx','NEC_-_PC-FX',['cue','chd'],{bios:{files:['pcfx.rom'],required:true}}),
  // SNK e Bandai
  W('ngp','NGP','Neo Geo Pocket','SNK',1998,'#b4b4c8','mednafen_ngp','SNK_-_Neo_Geo_Pocket',['ngp']),
  W('ngpc','NGPC','Neo Geo Pocket Color','SNK',1999,'#64c8f0','mednafen_ngp','SNK_-_Neo_Geo_Pocket_Color',['ngc','ngpc','npc']),
  W('wonderswan','WS','WonderSwan','Bandai',1999,'#a0a0b4','mednafen_wswan','Bandai_-_WonderSwan',['ws']),
  W('wonderswancolor','WSC','WonderSwan Color','Bandai',2000,'#8c78f0','mednafen_wswan','Bandai_-_WonderSwan_Color',['wsc','pc2']),
  // Atari e outros
  W('atari2600','2600','Atari 2600','Atari',1977,'#ffaa3c','stella2014','Atari_-_2600',['a26','bin']),
  W('atari5200','5200','Atari 5200','Atari',1982,'#e68c46','a5200','Atari_-_5200',['a52','bin'],{bios:{files:['5200.rom'],required:true}}),
  W('atari7800','7800','Atari 7800','Atari',1986,'#dc7850','prosystem','Atari_-_7800',['a78','bin'],{bios:{files:['7800 BIOS (U).rom'],required:false}}),
  W('atarilynx','LYNX','Atari Lynx','Atari',1989,'#f0a03c','handy','Atari_-_Lynx',['lnx','lyx','o'],{bios:{files:['lynxboot.img'],required:true}}),
  W('jaguar','JAG','Atari Jaguar','Atari',1993,'#e05050','virtualjaguar','Atari_-_Jaguar',['j64','jag']),
  W('colecovision','CV','ColecoVision','Coleco',1982,'#5a8cdc','gearcoleco','Coleco_-_ColecoVision',['col','cv','rom'],{bios:{files:['colecovision.rom'],required:true}}),
  // Fliperama
  W('arcade','MAME','Fliperama (MAME 2003-Plus)','Arcade','MAME','#ffd246','mame2003_plus','MAME',[]),
  W('fbneo','FBNEO','FinalBurn Neo','Arcade','FBNeo','#ff9a3c','fbneo','FBNeo_-_Arcade_Games',[]),
  // Computadores
  W('amstradcpc','CPC','Amstrad CPC','Amstrad',1984,'#3cc8b4','cap32','Amstrad_-_CPC',['dsk','sna','cdt']),
  W('zxspectrum','ZX','ZX Spectrum','Sinclair',1982,'#f05a78','fuse','Sinclair_-_ZX_Spectrum',['tzx','tap','z80','sna','szx']),
  W('zx81','ZX81','ZX81','Sinclair',1981,'#b4788c','81','Sinclair_-_ZX_81',['p','t81']),
  W('c64','C64','Commodore 64','Commodore',1982,'#8c8cff','vice_x64sc','Commodore_-_64',['d64','t64','prg','crt','tap']),
  W('amiga','AMIGA','Amiga','Commodore',1985,'#ff8c5a','puae','Commodore_-_Amiga',['adf','hdf','lha','ipf'],{bios:{files:['kick34005.A500','kick40068.A1200'],required:false}}),
  W('dos','DOS','MS-DOS','PC',1981,'#78b4dc','dosbox_pure','DOS',['dosz','exe','com','bat'],{threads:true}),
  W('prboom','DOOM','Doom (PrBoom)','id Software',1993,'#c83c28','prboom','DOOM',['wad']),
  // Emuladores instalados pelo usuário (o Lume só abre o programa com o jogo).
  X('ps2','PS2','PlayStation 2','Sony',2000,'#5a78ff',{name:'PCSX2',site:'https://pcsx2.net',args:['-batch','-fullscreen','--','{rom}'],bundled:{dir:'pcsx2',exe:'pcsx2-qt.exe',version:'2.8.2',license:'GPL-3.0',copyToData:true,portable:'file:portable.txt'},note:'O PS2 precisa da BIOS do seu próprio console: coloque o arquivo em roms\\ps2\\bios (o Lume já aponta o PCSX2 para lá).'},'Sony_-_PlayStation_2',['iso','chd','cso','bin','gz']),
  X('ps3','PS3','PlayStation 3','Sony',2006,'#6e6e8c',{name:'RPCS3',site:'https://rpcs3.net',args:['--no-gui','{rom}'],bundled:{dir:'rpcs3',exe:'rpcs3.exe',version:'0.0.43',license:'GPL-2.0',env:'RPCS3_CONFIG_DIR'},note:'O firmware do PS3 (PS3UPDAT.PUP) é baixado do site da Sony e instalado pelo RPCS3: clique em "Abrir o RPCS3" e use File > Install Firmware.'},'Sony_-_PlayStation_3',['iso','bin'],{folders:'ps3'}),
  X('gamecube','GC','GameCube','Nintendo',2001,'#8264dc',{name:'Dolphin',site:'https://dolphin-emu.org',args:['-b','-e','{rom}'],bundled:{dir:'dolphin',exe:'Dolphin.exe',version:'2609b',license:'GPL-2.0-or-later',userArg:'-u'}},'Nintendo_-_GameCube',['iso','gcm','rvz','gcz','ciso']),
  X('wii','WII','Nintendo Wii','Nintendo',2006,'#a0d2f0',{name:'Dolphin',site:'https://dolphin-emu.org',args:['-b','-e','{rom}'],bundled:{dir:'dolphin',exe:'Dolphin.exe',version:'2609b',license:'GPL-2.0-or-later',userArg:'-u'}},'Nintendo_-_Wii',['iso','wbfs','rvz','gcz','wad']),
  X('wiiu','WIIU','Nintendo Wii U','Nintendo',2012,'#46b4dc',{name:'Cemu',site:'https://cemu.info',args:['-f','-g','{rom}'],bundled:{dir:'cemu',exe:'Cemu.exe',version:'2.6',license:'MPL-2.0',copyToData:true,portable:'dir:portable'},note:'Jogos de Wii U criptografados (.wud/.wux) precisam do keys.txt do seu console em %APPDATA%\\Lume Homebrew\\emuladores\\cemu\\portable.'},'Nintendo_-_Wii_U',['wux','wud','wua','rpx']),
  X('3ds','3DS','Nintendo 3DS','Nintendo',2011,'#e65050',{name:'Azahar',site:'https://azahar-emu.org',args:['{rom}'],bundled:{dir:'azahar',exe:'azahar.exe',version:'2127.0.1',license:'GPL-3.0',copyToData:true,portable:'dir:user'},note:'Use jogos de 3DS descriptografados.'},'Nintendo_-_Nintendo_3DS',['3ds','cci','cxi','3dsx']),
  X('dreamcast','DC','Dreamcast','Sega',1998,'#f08c3c',{name:'Flycast',site:'https://github.com/flyinghead/flycast',args:['{rom}'],bundled:{dir:'flycast',exe:'flycast.exe',version:'2.7',license:'GPL-2.0',copyToData:true},note:'A BIOS do Dreamcast é opcional (dc_boot.bin e dc_flash.bin em %APPDATA%\\Lume Homebrew\\emuladores\\flycast\\data).'},'Sega_-_Dreamcast',['cdi','gdi','chd','cue']),
  X('xbox','XBOX','Xbox','Microsoft',2001,'#64c85a',{name:'xemu',site:'https://xemu.app',args:['-dvd_path','{rom}'],bundled:{dir:'xemu',exe:'xemu.exe',version:'0.8.139',license:'GPL-2.0',copyToData:true,portable:'file:xemu.toml'},note:'O Xbox precisa de arquivos do seu próprio console (MCPX boot ROM, BIOS e imagem do HD). Na primeira vez, clique em "Abrir o xemu" e indique esses arquivos em Machine > Settings.'},'Microsoft_-_Xbox',['iso','xiso']),
  // Switch: o Lume não traz nem indica emulador. Só abre o programa que a própria pessoa já instalou.
  X('switch','NSW','Nintendo Switch','Nintendo',2017,'#e63c50',{name:'',site:'',args:['{rom}'],note:'O Lume não inclui nem indica emulador de Switch. Escolha o programa que você já tem instalado; as chaves e o firmware são por sua conta.'},'',['nsp','xci'])
];

const WEB_IDS=CONSOLES.filter(c=>c.kind==='web').map(c=>c.id);
module.exports={CONSOLES,WEB_IDS};
