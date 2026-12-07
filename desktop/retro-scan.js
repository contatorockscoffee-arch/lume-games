// Escanear pasta ou disco: acha os jogos do PRÓPRIO usuário em qualquer pasta (inclusive HD externo)
// e descobre o console de cada um. Não copia, não move e não grava nada na pasta escaneada.
//
// Ordem para descobrir o console:
//   1) nome de uma pasta acima do arquivo ("snes", "PS2", "Nintendo 64", "Nintendo - Super Nintendo Entertainment System"...);
//   2) extensão que só um console usa (.sfc, .z64, .gba, .nds, .wbfs, .rvz, .nsp...);
//   3) conteúdo do disco para .iso/.bin/.cue (PS1, PS2, PSP, GameCube, Wii, Saturn, Mega CD, Dreamcast, Xbox);
//   4) .zip com um único jogo dentro de extensão conhecida.
// O que não der para saber fica em "não identificados" (com exemplos), para a pessoa pôr numa pasta com o nome do console.
const fs=require('fs');
const fsp=fs.promises;
const path=require('path');
const {CONSOLES}=require('./retro-consoles');
const {sniffContent,isoConsole}=require('./retro-sniff');

const byId=Object.fromEntries(CONSOLES.map(c=>[c.id,c]));
const norm=s=>String(s).normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'');

// Nomes de pasta que indicam cada console (comparação sem acento, espaço ou pontuação).
const EXTRA_ALIASES={
  nes:['nes','famicom','fds','nintendoentertainmentsystem','nintendo8bits'],
  snes:['snes','supernintendo','sfc','superfamicom','supernes'],
  n64:['n64','nintendo64'],
  gb:['gb','gameboy'],gbc:['gbc','gameboycolor'],gba:['gba','gameboyadvance'],
  nds:['nds','ds','nintendods'],virtualboy:['vb','virtualboy'],
  megadrive:['megadrive','genesis','segagenesis','segamegadrive','md'],
  mastersystem:['mastersystem','sms','segamastersystem'],gamegear:['gamegear','gg','segagamegear'],
  sg1000:['sg1000','sg'],segacd:['segacd','megacd','segamegacd'],sega32x:['32x','sega32x'],saturn:['saturn','segasaturn','ss'],
  ps1:['ps1','psx','psone','playstation','playstation1','sonyplaystation'],psp:['psp','playstationportable'],
  pcengine:['pcengine','pce','turbografx','turbografx16','tg16'],pcenginecd:['pcenginecd','pcecd','turbografxcd','tgcd'],
  supergrafx:['supergrafx','sgx'],pcfx:['pcfx'],
  ngp:['ngp','neogeopocket'],ngpc:['ngpc','neogeopocketcolor'],wonderswan:['wonderswan','ws','wswan'],wonderswancolor:['wonderswancolor','wsc','wswanc'],
  atari2600:['atari2600','2600','a2600','vcs'],atari5200:['atari5200','5200','a5200'],atari7800:['atari7800','7800','a7800'],
  atarilynx:['lynx','atarilynx'],jaguar:['jaguar','atarijaguar'],colecovision:['colecovision','coleco'],
  arcade:['arcade','mame','mame2003','mame2003plus','fliperama'],fbneo:['fbneo','fba','finalburn','finalburnneo','finalburnalpha'],
  amstradcpc:['amstradcpc','cpc','amstrad'],zxspectrum:['zxspectrum','spectrum','zx'],zx81:['zx81'],c64:['c64','commodore64'],
  amiga:['amiga','commodoreamiga'],dos:['dos','msdos','pcdos'],prboom:['doom','prboom'],
  ps2:['ps2','playstation2'],ps3:['ps3','playstation3'],gamecube:['gamecube','gc','ngc','nintendogamecube'],wii:['wii','nintendowii'],
  wiiu:['wiiu','nintendowiiu'],'3ds':['3ds','nintendo3ds'],dreamcast:['dreamcast','dc','segadreamcast'],xbox:['xbox','microsoftxbox'],
  switch:['switch','nsw','nintendoswitch']
};
const ALIAS=new Map();
for(const c of CONSOLES){
  for(const a of [c.id,c.name,c.repo||'',...(EXTRA_ALIASES[c.id]||[])]){const k=norm(a);if(k&&!ALIAS.has(k))ALIAS.set(k,c.id)}
}
const consoleFromFolder=name=>ALIAS.get(norm(name))||null;

// Extensões que só um console usa (as de vários consoles ficam de fora e vão para o passo 3).
const EXT=new Map();
{
  const count=new Map();
  for(const c of CONSOLES)for(const e of new Set(c.ext))count.set(e,(count.get(e)||[]).concat(c.id));
  for(const [e,ids] of count)if(ids.length===1)EXT.set(e,ids[0]);
  EXT.set('gb','gb');                 // .gb também abre no GBC, mas o console é o Game Boy
  // programas do Windows, BIOS (.rom) e arquivos de programador (.o) não viram jogo só pela extensão
  for(const e of ['exe','com','bat','rom','o','dsk','p','gz','sc','crt','lha','cv','bs'])EXT.delete(e);
}
const AMBIGUOUS=new Set(['iso','bin','cue','chd','img','zip','7z','tap','sna','pbp','md','cso','rvz','gcz','wia','wad']);
for(const e of AMBIGUOUS)EXT.delete(e);
// 2.8.6: detecção pelo conteúdo (retro-sniff.js).
const ALL_EXT=new Set(CONSOLES.flatMap(c=>c.ext));
const BIOS_NAMES=new Set(CONSOLES.flatMap(c=>c.bios?.files||[]).map(f=>f.toLowerCase()));
// Tipos que nunca são ROM: nem abre o arquivo.
const NOT_GAME=new Set(('jpg jpeg png gif bmp webp ico svg tif tiff psd mp3 mp4 m4a m4v mkv avi mov wmv flv webm wav flac ogg opus aac '+
  'pdf doc docx xls xlsx ppt pptx odt ods txt nfo ini cfg conf json xml yml yaml html htm css js ts mjs map log csv srt sub '+
  'dll sys msi lnk url ttf otf woff woff2 db sqlite srm sav state part torrent pkg py pyc java class jar apk dmg '+
  'rar tar xz bz2 iso_ md5 sha1 sfv par2 dat cht pnach').split(' '));
const MAX_UNKNOWN=8*1024**3;     // arquivo sem extensão conhecida: só olha o cabeçalho até 8 GB
// Pasta de um console + conteúdo de um console compatível: vale a pasta (ex.: jogo de GB na pasta GBC).
const COMPAT={gbc:['gb'],gb:['gbc'],ps2:['psp'],sega32x:['megadrive'],megadrive:['sega32x']};
const CD_CONSOLES=new Set(['ps1','ps2','segacd','saturn','pcenginecd','pcfx','dreamcast']);
const DVD_CONSOLES=new Set(['ps2','psp','xbox']);
const SKIP_DIRS=new Set(['windows','programfiles','programfilesx86','programdata','appdata','systemvolumeinformation','recycler','nodemodules','git','windowsapps','msocache','perflogs','recovery','boot']);

// ---------- leitura do conteúdo de discos
async function readAt(fd,pos,len){const buf=Buffer.alloc(len);const {bytesRead}=await fd.read(buf,0,len,pos);return buf.subarray(0,bytesRead)}
const has=(buf,at,text)=>buf.length>=at+text.length&&buf.toString('latin1',at,at+text.length)===text;

async function sniffDisc(file){
  let fd;
  try{
    fd=await fsp.open(file,'r');
    const head=await readAt(fd,0,0x40);
    if(head.length>=0x20){
      if(head.readUInt32BE(0x1c)===0xc2339f3d)return 'gamecube';
      if(head.readUInt32BE(0x18)===0x5d1c9ea3)return 'wii';
    }
    for(const at of [0,0x10]){
      if(has(head,at,'SEGA SEGASATURN'))return 'saturn';
      if(has(head,at,'SEGADISCSYSTEM'))return 'segacd';
      if(has(head,at,'SEGA SEGAKATANA'))return 'dreamcast';
    }
    if(has(await readAt(fd,0x10000,20),0,'MICROSOFT*XBOX*MEDIA'))return 'xbox';
    // ISO 9660: setor de 2048 (iso) ou 2352 (bin de CD, modo 1 ou 2)
    // ISO 9660: setor de 2048 (iso) ou 2352 (bin de CD, modo 1 ou 2). PS1/PS2/PSP pelo SYSTEM.CNF (retro-sniff.js).
    for(const [size,data] of [[2048,0],[2352,16],[2352,24]]){
      const pvd=await readAt(fd,16*size+data,8);
      if(!has(pvd,1,'CD001'))continue;
      return await isoConsole(lba=>readAt(fd,lba*size+data,2048));
    }
    return null;
  }catch{return null}
  finally{await fd?.close().catch(()=>{})}
}
// Cartucho de Mega Drive / 32X: "SEGA" no cabeçalho em 0x100.
async function sniffCart(file){
  let fd;
  try{fd=await fsp.open(file,'r');const h=await readAt(fd,0x100,16);if(has(h,0,'SEGA 32X'))return 'sega32x';return /^ ?SEGA/.test(h.toString('latin1'))?'megadrive':null}
  catch{return null}finally{await fd?.close().catch(()=>{})}
}
// GameCube ou Wii comprimido (Dolphin): RVZ/WIA guardam o tipo do disco em 0x48; GCZ, em 0x04.
async function sniffDolphin(file){
  let fd;
  try{
    fd=await fsp.open(file,'r');const h=await readAt(fd,0,0x50);
    if(has(h,0,'RVZ')||has(h,0,'WIA')){const t=h.readUInt32BE(0x48);return t===1?'gamecube':t===2?'wii':null}
    if(h.readUInt32LE(0)===0xb10bc001){const t=h.readUInt32LE(4);return t===0?'gamecube':t===1?'wii':null}
    return null;
  }catch{return null}finally{await fd?.close().catch(()=>{})}
}
// .cue: olha o primeiro .bin citado
async function sniffCue(file){
  try{
    const text=await fsp.readFile(file,'latin1');
    const m=text.match(/FILE\s+"([^"]+)"/i)||text.match(/FILE\s+(\S+)/i);
    if(!m)return {console:null,tracks:[]};
    const tracks=[...text.matchAll(/FILE\s+"([^"]+)"/gi)].map(x=>x[1].toLowerCase());
    return {console:await sniffDisc(path.join(path.dirname(file),m[1])),tracks};
  }catch{return {console:null,tracks:[]}}
}
// .zip: nomes do diretório central (fim do arquivo). Um jogo só, de extensão conhecida → esse console.
async function sniffZip(file,size){
  let fd;
  try{
    fd=await fsp.open(file,'r');
    const tail=await readAt(fd,Math.max(0,size-65557),Math.min(size,65557));
    const eocd=tail.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
    if(eocd<0)return null;
    const cdSize=tail.readUInt32LE(eocd+12),cdOffset=tail.readUInt32LE(eocd+16);
    const cd=await readAt(fd,cdOffset,Math.min(cdSize,1<<20));
    const found=new Set();let names=0;
    for(let i=0;i+46<=cd.length&&cd.readUInt32LE(i)===0x02014b50;){
      const n=cd.readUInt16LE(i+28),x=cd.readUInt16LE(i+30),k=cd.readUInt16LE(i+32);
      const name=cd.toString('utf8',i+46,i+46+n);
      if(!name.endsWith('/')){names++;const id=EXT.get(path.extname(name).slice(1).toLowerCase());if(id)found.add(id)}
      i+=46+n+x+k;
    }
    return found.size===1&&names<=4?[...found][0]:null;
  }catch{return null}
  finally{await fd?.close().catch(()=>{})}
}

function accepts(c,name){
  const ext=path.extname(name).slice(1).toLowerCase();
  if(!c.ext.length)return ext==='zip'||ext==='7z';
  if(c.bios?.files.some(b=>b.toLowerCase()===name.toLowerCase()))return false;
  if(/\(track\s*(?:[2-9]|\d{2,})\)/i.test(name)&&['bin','iso'].includes(ext))return false;
  return c.ext.includes(ext)||ext==='zip'||ext==='7z';
}

// Arquivos da pasta de um console, em qualquer nível (psx/Jogo/Jogo/Jogo.cue). rel = caminho a partir da pasta do console, com "/".
// ps3: a pasta que tem PS3_GAME é o jogo e não é aberta por dentro.
async function arquivosDoConsole(root,{ps3=false,cue=false,maxDepth=12}={}){
  const out=[];
  async function walk(dir,rel,depth){
    let entries;try{entries=await fsp.readdir(dir,{withFileTypes:true})}catch{return}
    // Console que abre .cue: numa subpasta com .cue/.m3u, os .bin/.img são faixas do disco. O PS1 do PC abre o próprio .bin, que continua.
    const disco=cue&&depth>0&&entries.some(e=>e.isFile()&&/\.(?:cue|m3u)$/i.test(e.name));
    for(const e of entries){
      const file=path.join(dir,e.name),r=rel+e.name;
      // PS3: um .bin solto dentro de subpasta é parte do jogo, não outro jogo
      if(e.isFile()){if(!((disco||ps3&&depth>0)&&/\.(?:bin|img)$/i.test(e.name)))out.push({name:e.name,file,rel:r,folder:false});continue}
      if(!e.isDirectory()||/^[.$]/.test(e.name)||e.name.toLowerCase()==='bios')continue;
      if(ps3){
        const eboot=path.join(file,'PS3_GAME','USRDIR','EBOOT.BIN');
        try{await fsp.access(eboot);out.push({name:e.name,file:eboot,rel:r,folder:true});continue}catch{}
      }
      if(depth<maxDepth)await walk(file,r+'/',depth+1);
    }
  }
  await walk(root,'',0);
  return out;
}

// Escaneia a pasta (recursivo). onProgress({dirs,files,found}) a cada ~250 ms. shouldStop() cancela.
async function scanFolder(root,{skip=[],onProgress=()=>{},shouldStop=()=>false,maxDepth=14}={}){
  const skipNorm=skip.map(p=>path.resolve(p).toLowerCase()+path.sep);
  const games=[],unknown=[],stats={dirs:0,files:0};
  let last=0;
  const tick=()=>{const now=Date.now();if(now-last>250){last=now;onProgress({...stats,found:games.length,unknown:unknown.length})}};
  async function walk(dir,hint,depth){
    if(shouldStop())return;
    if(skipNorm.some(s=>(dir.toLowerCase()+path.sep).startsWith(s)))return;
    let entries;try{entries=await fsp.readdir(dir,{withFileTypes:true})}catch{return}
    stats.dirs++;tick();
    // PS3: pasta de jogo com PS3_GAME/USRDIR/EBOOT.BIN
    if(entries.some(e=>e.isDirectory()&&e.name.toUpperCase()==='PS3_GAME')){
      const eboot=path.join(dir,'PS3_GAME','USRDIR','EBOOT.BIN');
      try{const st=await fsp.stat(eboot);games.push({path:eboot,file:path.basename(dir),console:'ps3',size:st.size,folder:true,how:'pasta PS3_GAME'});return}catch{}
    }
    const cueTracks=new Set();
    const files=entries.filter(e=>e.isFile());
    for(const e of files.filter(e=>/\.cue$/i.test(e.name))){
      const info=await sniffCue(path.join(dir,e.name));
      for(const t of info.tracks)cueTracks.add(t);
      e._cue=info.console;
    }
    for(const e of files){
      if(shouldStop())return;
      stats.files++;tick();
      const name=e.name,ext=path.extname(name).slice(1).toLowerCase();
      if(cueTracks.has(name.toLowerCase())||NOT_GAME.has(ext)||BIOS_NAMES.has(name.toLowerCase()))continue;
      const full=path.join(dir,name);
      const known=ALL_EXT.has(ext)||AMBIGUOUS.has(ext);
      let id=null,how='';
      // 2.8.6: primeiro o conteúdo (cabeçalho do arquivo); o nome da pasta e a extensão só decidem quando o conteúdo não diz nada.
      if(ext!=='cue'&&ext!=='zip'&&ext!=='7z'){
        let size=0;try{size=(await fsp.stat(full)).size}catch{continue}
        if(!known&&(size<1024||size>MAX_UNKNOWN))continue;
        const found=await sniffContent(full,size);
        if(found?.id){
          if(hint&&(found.id===hint||COMPAT[hint]?.includes(found.id))){id=hint;how='nome da pasta + '+found.how}
          else{id=found.id;how=found.how}
        }else if(found?.family){
          const fam=found.family==='cd'?CD_CONSOLES:DVD_CONSOLES;
          if(hint&&fam.has(hint)){id=hint;how='nome da pasta + .chd de '+(found.family==='cd'?'CD':'DVD')}
          else if(found.family==='dvd'){id='ps2';how='conteúdo do .chd (DVD)'}
          else{unknown.push(full);continue}                 // CD em .chd fora de uma pasta de console: não dá para saber qual
        }
        if(id){games.push({path:full,file:name,console:id,size,how});continue}
        if(!known)continue;                                  // extensão desconhecida sem assinatura: não é jogo
      }
      if(!ext)continue;
      if(hint&&accepts(byId[hint],name)){id=hint;how='nome da pasta'}
      else if(EXT.has(ext)){id=EXT.get(ext);how='extensão .'+ext}
      else if(!AMBIGUOUS.has(ext))continue;                 // .txt, .jpg, .exe... não são jogos
      else{
        let size=0;try{size=(await fsp.stat(full)).size}catch{continue}
        if(ext==='cue'){id=e._cue;how='conteúdo do disco'}
        else if(['iso','bin','img'].includes(ext)&&size>=1<<20){id=await sniffDisc(full);how='conteúdo do disco'}
        if(!id&&['bin','md'].includes(ext)&&size<=16<<20){id=await sniffCart(full);how='cabeçalho do cartucho'}
        else if(ext==='zip'){id=await sniffZip(full,size);how='conteúdo do .zip'}
        else if(['rvz','wia','gcz'].includes(ext)){id=await sniffDolphin(full);how='cabeçalho do disco'}
        if(id&&!accepts(byId[id],name))id=null;
        if(!id){if(size>=16384&&ext!=='md')unknown.push(full);continue}   // .md sem cabeçalho SEGA é texto
      }
      let size=0;try{size=(await fsp.stat(full)).size}catch{continue}
      games.push({path:full,file:name,console:id,size,how});
    }
    if(depth>=maxDepth)return;
    for(const e of entries){
      if(!e.isDirectory()||e.name.startsWith('$')||e.name.startsWith('.')||SKIP_DIRS.has(norm(e.name)))continue;
      await walk(path.join(dir,e.name),consoleFromFolder(e.name)||hint,depth+1);
    }
  }
  await walk(path.resolve(root),consoleFromFolder(path.basename(root)),0);
  onProgress({...stats,found:games.length,unknown:unknown.length,done:true});
  return {games,unknown,stats,canceled:shouldStop()};
}

module.exports={arquivosDoConsole,scanFolder,sniffDisc,sniffZip,consoleFromFolder,EXT,_internals:{norm,ALIAS}};
