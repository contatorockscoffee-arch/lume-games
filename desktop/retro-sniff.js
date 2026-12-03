// 2.8.6: reconhece o console de uma ROM pelo CONTEÚDO do arquivo (cabeçalho/assinatura), não só pelo nome.
// Lê poucos bytes em posições fixas (no máximo ~1 KB por arquivo) e nunca grava nada.
// Devolve {id, how} quando a assinatura é forte, {family:'cd'|'dvd'} para CHD de CD/DVD (o console
// sai do nome da pasta), ou null quando o conteúdo não diz nada (aí vale a pasta/extensão, como antes).
const fsp=require('fs').promises;
const zlib=require('zlib');

async function readAt(fd,pos,len){const buf=Buffer.alloc(len);const {bytesRead}=await fd.read(buf,0,len,pos);return buf.subarray(0,bytesRead)}
const has=(buf,at,text)=>buf.length>=at+text.length&&buf.toString('latin1',at,at+text.length)===text;
const hasHex=(buf,at,hex)=>{const b=Buffer.from(hex,'hex');return buf.length>=at+b.length&&buf.subarray(at,at+b.length).equals(b)};
const u32be=(b,at)=>b.length>=at+4?b.readUInt32BE(at):-1;

const LOGO_GB='ceed6666cc0d000b';   // começo do logo da Nintendo em 0x104 (Game Boy / Color)
const LOGO_GBA='24ffae51699aa221';  // começo do logo em 0x04 (GBA) e em 0xC0 (DS)
const SNES_SIZES=new Set([0,512]);  // ROM pura ou com cabeçalho de copiadora de 512 bytes

// .pbp (EBOOT): PARAM.SFO diz CATEGORY "ME" para PS1 (PSone Classics); o resto é PSP.
async function pbpCategory(fd,head){
  const sfoAt=head.readUInt32LE(8);
  const sfo=await readAt(fd,sfoAt,0x1000);
  if(!has(sfo,0,'\0PSF'))return null;
  const keys=sfo.readUInt32LE(8),data=sfo.readUInt32LE(12),count=sfo.readUInt32LE(16);
  for(let i=0;i<count&&0x14+i*16+16<=sfo.length;i++){
    const e=0x14+i*16,k=keys+sfo.readUInt16LE(e),end=sfo.indexOf(0,k);
    if(sfo.toString('latin1',k,end)!=='CATEGORY')continue;
    const v=data+sfo.readUInt32LE(e+12);
    return sfo.toString('latin1',v,v+2);
  }
  return null;
}

// ISO 9660 da Sony: "PSP GAME" = PSP; "PLAYSTATION" + SYSTEM.CNF com BOOT2 = PS2, com BOOT = PS1.
// readSector(lba) devolve os 2048 bytes de dados do setor (de um .iso, .bin, .cso ou .gz).
// Lê o diretório raiz inteiro (até 32 setores), não só o primeiro.
async function isoConsole(readSector){
  const pvd=await readSector(16);
  if(!has(pvd,1,'CD001'))return null;
  const system=pvd.toString('latin1',8,40).trim();
  if(/^PSP GAME/.test(system))return 'psp';
  if(system!=='PLAYSTATION')return null;
  const rootLba=pvd.readUInt32LE(158),rootLen=pvd.readUInt32LE(166);
  const sectors=Math.max(1,Math.min(32,Math.ceil(rootLen/2048)));
  for(let s=0;s<sectors;s++){
    const dir=await readSector(rootLba+s);
    if(dir.length<34)return null;                       // não deu para ler o diretório: não chuta
    for(let i=0;i+33<dir.length;){
      const len=dir[i];if(!len)break;
      const nameLen=dir[i+32],name=dir.toString('latin1',i+33,i+33+nameLen);
      if(/^SYSTEM\.CNF/i.test(name)){
        const cnf=(await readSector(dir.readUInt32LE(i+2))).toString('latin1',0,256);
        return /BOOT2\s*=/i.test(cnf)?'ps2':/BOOT\s*=/i.test(cnf)?'ps1':null;
      }
      i+=len;
    }
  }
  return 'ps1';                                          // PLAYSTATION sem SYSTEM.CNF: discos antigos de PS1
}

// .cso (CISO): blocos deflate com índice no começo. Usado por PSP E por PS2, então abre o disco para saber.
function csoReader(fd,head){
  const total=Number(head.readBigUInt64LE(8)),block=head.readUInt32LE(16),align=head[21];
  if(!block||(block&(block-1))||block>(1<<20)||align>16)return null;
  const cache=new Map();
  return async lba=>{
    const off=lba*2048;if(off+2048>total)return Buffer.alloc(0);
    const b=Math.floor(off/block);
    let data=cache.get(b);
    if(!data){
      const idx=await readAt(fd,0x18+b*4,8);if(idx.length<8)return Buffer.alloc(0);
      const a=idx.readUInt32LE(0),n=idx.readUInt32LE(4);
      const pos=(a&0x7fffffff)*2**align,end=(n&0x7fffffff)*2**align;
      if(end<=pos||end-pos>block*2)return Buffer.alloc(0);
      const raw=await readAt(fd,pos,end-pos);
      try{data=(a&0x80000000)?raw.subarray(0,block):zlib.inflateRawSync(raw,{finishFlush:zlib.constants.Z_SYNC_FLUSH})}catch{return Buffer.alloc(0)}
      cache.set(b,data);
    }
    const at=off-b*block;return data.subarray(at,at+2048);
  };
}

// .gz do PCSX2: descomprime só o começo (até 8 MB comprimidos) para achar o SYSTEM.CNF.
async function gzConsole(fd,size){
  const raw=await readAt(fd,0,Math.min(size,8<<20));
  let iso;try{iso=zlib.gunzipSync(raw,{finishFlush:zlib.constants.Z_SYNC_FLUSH,maxOutputLength:64<<20})}catch{return null}
  return isoConsole(async lba=>iso.subarray(lba*2048,lba*2048+2048));
}

// .chd (MAME): as etiquetas de metadados dizem se é CD, GD-ROM (Dreamcast) ou DVD.
async function chdKind(fd,head){
  const version=u32be(head,12);
  const metaAt=version>=5?Number(head.readBigUInt64BE(0x30)):Number(head.readBigUInt64BE(0x24));
  let at=metaAt;
  for(let n=0;at>0&&n<32;n++){
    const m=await readAt(fd,at,16);if(m.length<16)break;
    const tag=m.toString('latin1',0,4);
    if(tag==='CHGD'||tag==='CHGT')return {id:'dreamcast',how:'conteúdo do .chd (GD-ROM)'};
    if(tag==='DVD ')return {family:'dvd'};
    if(tag==='CHCD'||tag==='CHTR'||tag==='CHT2')return {family:'cd'};
    at=Number(m.readBigUInt64BE(8));
  }
  return null;
}

// Cabeçalho interno do Super Nintendo: soma de verificação + complemento = 0xFFFF e título em texto.
async function snesHeader(fd,size){
  if(size<0x20000||size>(12<<20)+512||!SNES_SIZES.has(size%1024))return false;
  const skip=size%1024;
  for(const base of [0x7fc0,0xffc0]){
    const h=await readAt(fd,skip+base,0x20);if(h.length<0x20)continue;
    const comp=h.readUInt16LE(0x1c),sum=h.readUInt16LE(0x1e);
    if((comp^sum)!==0xffff||sum===0||sum===0xffff)continue;
    const map=h[0x15];if((map&0xe0)!==0x20)continue;
    if([...h.subarray(0,21)].every(c=>c>=0x20&&c<0x7f))return true;
  }
  return false;
}

async function sniffContent(file,size){
  let fd;
  try{
    fd=await fsp.open(file,'r');
    const head=await readAt(fd,0,0x200);
    if(head.length<0x10)return null;
    const r=(id,how='cabeçalho do arquivo')=>({id,how});
    // cartuchos com assinatura no começo
    if(has(head,0,'NES\x1a'))return r('nes');
    if(has(head,0,'FDS\x1a')||has(head,1,'*NINTENDO-HVC*'))return r('nes');
    const w=u32be(head,0);
    if(w===0x80371240||w===0x37804012||w===0x40123780)return r('n64');
    if(hasHex(head,0x04,LOGO_GBA)&&head[0xb2]===0x96)return r('gba');
    if(hasHex(head,0xc0,LOGO_GBA)&&head.length>=0x15e&&head[0x15c]===0x56&&head[0x15d]===0xcf)return r('nds');
    if(hasHex(head,0x104,LOGO_GB))return r((head[0x143]&0x80)?'gbc':'gb');
    if(has(head,0x100,'SEGA 32X'))return r('sega32x');
    if(has(head,0,'LYNX\0'))return r('atarilynx');
    if(has(head,1,'ATARI7800'))return r('atari7800');
    if(has(head,0,'COPYRIGHT BY SNK CORPORATION')||has(head,0,' LICENSED BY SNK CORPORATION'))return r(head[0x23]===0x10?'ngpc':'ngp');
    // discos e contêineres
    if(has(head,0,'PS-X EXE'))return r('ps1');
    if(has(head,0,'\0PBP')){const cat=await pbpCategory(fd,head);return cat==='ME'?r('ps1','conteúdo do .pbp (PS1)'):cat?r('psp','conteúdo do .pbp'):null}
    if(has(head,0,'CISO')){
      const read=csoReader(fd,head),id=read?await isoConsole(read):null;
      return id?r(id,'conteúdo do .cso'):r('psp','cabeçalho .cso');
    }
    if(has(head,0,'ZISO'))return r('psp','cabeçalho .zso');
    if(head[0]===0x1f&&head[1]===0x8b){const id=await gzConsole(fd,size);return id?r(id,'conteúdo do .gz'):null}
    if(has(head,0,'MComprHD'))return chdKind(fd,head);
    if(has(head,0x100,'NCSD')||has(head,0x100,'NCCH')||has(head,0,'3DSX'))return r('3ds');
    if(has(head,0,'PFS0')||has(head,0x100,'HEAD'))return r('switch');
    if(has(head,0,'WBFS'))return r('wii');
    if(u32be(head,0)===0x20&&has(head,4,'Is\0\0'))return r('wii','cabeçalho .wad do Wii');
    if(has(head,0,'IWAD')||has(head,0,'PWAD'))return r('prboom');
    if(has(head,0,'RVZ')||has(head,0,'WIA')){const t=u32be(head,0x48);return t===1?r('gamecube'):t===2?r('wii'):null}
    if(head.readUInt32LE(0)===0xb10bc001){const t=head.readUInt32LE(4);return t===0?r('gamecube'):t===1?r('wii'):null}
    if(u32be(head,0x1c)===0xc2339f3d)return r('gamecube','conteúdo do disco');
    if(u32be(head,0x18)===0x5d1c9ea3)return r('wii','conteúdo do disco');
    for(const at of [0,0x10]){
      if(has(head,at,'SEGA SEGASATURN'))return r('saturn','conteúdo do disco');
      if(has(head,at,'SEGADISCSYSTEM'))return r('segacd','conteúdo do disco');
      if(has(head,at,'SEGA SEGAKATANA'))return r('dreamcast','conteúdo do disco');
    }
    // Disco ISO 9660 (iso 2048 ou bin 2352): PS1 × PS2 × PSP pelo SYSTEM.CNF, mesmo dentro da pasta de outro console.
    if(size>=1<<20){
      for(const [sec,data] of [[2048,0],[2352,16],[2352,24]]){
        const pvd=await readAt(fd,16*sec+data,8);
        if(!has(pvd,1,'CD001'))continue;
        const id=await isoConsole(lba=>readAt(fd,lba*sec+data,2048));
        if(id)return r(id,'conteúdo do disco (SYSTEM.CNF)');
        break;
      }
    }
    if(/^ ?SEGA/.test(head.toString('latin1',0x100,0x110)))return r('megadrive');   // depois dos discos Sega
    // computadores
    if(has(head,0,'DOS')&&(size===901120||size===1802240))return r('amiga');
    if(has(head,0,'CAPS'))return r('amiga');
    if(has(head,0,'ZXTape!\x1a'))return r('zxspectrum');
    if(has(head,0,'MV - CPC')||has(head,0,'EXTENDED CPC DSK'))return r('amstradcpc');
    if(has(head,0,'C64 CARTRIDGE')||has(head,0,'C64 tape image')||has(head,0,'C64S tape'))return r('c64');
    // Master System / Game Gear: "TMR SEGA" perto do fim do primeiro banco; a região diz qual dos dois.
    for(const at of [0x7ff0,0x3ff0,0x1ff0]){
      if(size<at+16)continue;
      const t=await readAt(fd,at,16);
      if(!has(t,0,'TMR SEGA'))continue;
      const region=t[15]>>4;
      return r(region>=5&&region<=7?'gamegear':'mastersystem');
    }
    if(await snesHeader(fd,size))return r('snes');
    return null;
  }catch{return null}
  finally{await fd?.close().catch(()=>{})}
}

module.exports={sniffContent,isoConsole};
