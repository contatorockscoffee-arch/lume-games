// Teste do "Escanear pasta ou disco" (retro-scan.js), sem abrir o app.
// Monta um "HD" de mentira com arquivos sintéticos (só cabeçalhos; nenhum jogo de verdade) e confere o console de cada um.
// Uso: node test/test-scan.js
const fs=require('fs');
const path=require('path');
const os=require('os');
const zlib=require('zlib');
const {scanFolder}=require('../retro-scan');

const hd=fs.mkdtempSync(path.join(os.tmpdir(),'lume-hd-'));
let failures=0;
const check=(name,ok,detail)=>{if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
const put=(rel,data)=>{const f=path.join(hd,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);return f};

// Disco ISO 9660 com SYSTEM.CNF (PS1/PS2) ou sistema "PSP GAME". sector=2048 (iso) ou 2352 (bin de CD, modo 2).
function iso9660({system,cnf,sector=2048,size=2<<20,longRoot=false}){
  const data=sector===2352?24:0,buf=Buffer.alloc(size);
  const at=lba=>lba*sector+data;
  const pvd=at(16);buf[pvd]=1;buf.write('CD001',pvd+1,'latin1');buf.write(system.padEnd(32,' '),pvd+8,'latin1');
  const rootLba=19;buf.writeUInt32LE(rootLba,pvd+156+2);buf.writeUInt32LE(longRoot?4096:2048,pvd+156+10);
  if(cnf){
    const rec=at(rootLba+(longRoot?1:0)),name='SYSTEM.CNF;1';   // longRoot: SYSTEM.CNF no 2º setor do diretório raiz
    buf[rec]=33+name.length;buf.writeUInt32LE(21,rec+2);buf.writeUInt32LE(cnf.length,rec+10);buf[rec+32]=name.length;buf.write(name,rec+33,'latin1');
    buf.write(cnf,at(21),'latin1');
  }
  return buf;
}
const withAt=(size,at,bytes)=>{const b=Buffer.alloc(size);bytes.copy?bytes.copy(b,at):b.write(bytes,at,'latin1');return b};
function zipOne(name,content){ // .zip "stored" com um arquivo
  const crc=zlib.crc32(content),n=Buffer.from(name);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(content.length,18);local.writeUInt32LE(content.length,22);local.writeUInt16LE(n.length,26);
  const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50,0);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt32LE(crc,16);cd.writeUInt32LE(content.length,20);cd.writeUInt32LE(content.length,24);cd.writeUInt16LE(n.length,28);
  const offset=0,cdOffset=30+n.length+content.length;
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+n.length,12);end.writeUInt32LE(cdOffset,16);
  cd.writeUInt32LE(offset,42);
  return Buffer.concat([local,n,content,cd,n,end]);
}

(async()=>{
  const expect={
    [put('Jogos/SNES/Chrono Teste.sfc',Buffer.alloc(4096))]:'snes',
    [put('Jogos/Nintendo - Nintendo 64/Mario Teste.n64',Buffer.alloc(4096))]:'n64',
    [put('Bagunça/sem pasta/jogo.z64',Buffer.alloc(4096))]:'n64',
    [put('Bagunça/disco ps2.iso',iso9660({system:'PLAYSTATION',cnf:'BOOT2 = cdrom0:\\SLUS_000.00;1\r\nVER = 1.00\r\n'}))]:'ps2',
    [put('Bagunça/disco ps1.bin',iso9660({system:'PLAYSTATION',cnf:'BOOT = cdrom:\\SLUS_000.00;1\r\n',sector:2352,size:3<<20}))]:'ps1',
    [put('Bagunça/umd.iso',iso9660({system:'PSP GAME'}))]:'psp',
    [put('Bagunça/cubo.iso',withAt(2<<20,0x1c,Buffer.from([0xc2,0x33,0x9f,0x3d])))]:'gamecube',
    [put('Bagunça/wii.iso',withAt(2<<20,0x18,Buffer.from([0x5d,0x1c,0x9e,0xa3])))]:'wii',
    [put('Bagunça/wii comprimido.rvz',(()=>{const b=Buffer.alloc(0x100);b.write('RVZ\x01',0,'latin1');b.writeUInt32BE(2,0x48);return b})())]:'wii',
    [put('Bagunça/cubo comprimido.rvz',(()=>{const b=Buffer.alloc(0x100);b.write('RVZ\x01',0,'latin1');b.writeUInt32BE(1,0x48);return b})())]:'gamecube',
    [put('Bagunça/sonic.bin',withAt(65536,0x100,'SEGA MEGA DRIVE '))]:'megadrive',
    [put('Bagunça/zips/pokemon teste.zip',zipOne('pokemon teste.gba',Buffer.alloc(8192)))]:'gba',
    [put('Bagunça/PS3/Meu Jogo PS3/PS3_GAME/USRDIR/EBOOT.BIN',Buffer.alloc(4096))]:'ps3',
    [put('PlayStation 2/qualquer nome.iso',Buffer.alloc(4096))]:'ps2',
    [put('Fliperama/pacman.zip',zipOne('pacman.6e',Buffer.alloc(4096)))]:'arcade',
    [put('Nintendo DS/teste.nds',Buffer.alloc(4096))]:'nds'
  };
  // 2.8.6: pelo CONTEÚDO, com nome/extensão errados ou sem extensão (só cabeçalhos sintéticos).
  const hex=h=>Buffer.from(h,'hex');
  const gbRom=cgb=>{const b=withAt(32768,0x104,hex('ceed6666cc0d000b'));b[0x143]=cgb?0x80:0;return b};
  const snesRom=()=>{const b=Buffer.alloc(0x40000);b.write('JOGO TESTE SNES      ',0x7fc0,'latin1');b[0x7fd5]=0x20;b.writeUInt16LE(0x1234^0xffff,0x7fdc);b.writeUInt16LE(0x1234,0x7fde);return b};
  const smsRom=region=>{const b=Buffer.alloc(0x8000);b.write('TMR SEGA',0x7ff0,'latin1');b[0x7fff]=region<<4;return b};
  const pbp=category=>{const b=Buffer.alloc(0x400);b.write('\0PBP',0,'latin1');b.writeUInt32LE(0x28,8);
    const s=0x28;b.write('\0PSF',s,'latin1');b.writeUInt32LE(0x14+16,s+8);b.writeUInt32LE(0x14+16+16,s+12);b.writeUInt32LE(1,s+16);
    b.writeUInt16LE(0,s+0x14);b.writeUInt32LE(0,s+0x14+12);b.write('CATEGORY\0',s+0x14+16,'latin1');b.write(category,s+0x14+32,'latin1');return b};
  const chd=tag=>{const b=Buffer.alloc(0x200);b.write('MComprHD',0,'latin1');b.writeUInt32BE(5,12);b.writeBigUInt64BE(0x100n,0x30);b.write(tag,0x100,'latin1');return b};
  Object.assign(expect,{
    [put('Conteudo/jogo nes.rom',withAt(40960,0,'NES\x1a'))]:'nes',                    // .rom não diz nada; o cabeçalho diz
    [put('Conteudo/semextensao',withAt(8192,0,hex('80371240')))]:'n64',               // sem extensão
    [put('Conteudo/gb.dat2',gbRom(false))]:'gb',
    [put('Conteudo/gbc.bin',gbRom(true))]:'gbc',
    [put('Conteudo/snes.bin',snesRom())]:'snes',
    [put('Conteudo/master.bin',smsRom(4))]:'mastersystem',
    [put('Conteudo/gamegear.bin',smsRom(6))]:'gamegear',
    [put('Conteudo/ps1 classic.pbp',pbp('ME'))]:'ps1',
    [put('Conteudo/psp eboot.pbp',pbp('EG'))]:'psp',
    [put('Conteudo/dreamcast.chd',chd('CHGD'))]:'dreamcast',
    [put('PS1/qualquer.chd',chd('CHT2'))]:'ps1',                                        // CD em .chd: pasta decide
    [put('SNES/na pasta errada.sfc',withAt(40960,0,'NES\x1a'))]:'nes',                  // conteúdo vence a pasta
    [put('Game Boy Color/jogo de gb.gb',gbRom(false))]:'gbc',                           // compatível: vale a pasta
    [put('Conteudo/gba.agb',withAt(4096,4,hex('24ffae51699aa221')).fill(0x96,0xb2,0xb3))]:'gba'
  });
  // PS1 × PS2 × PSP dentro de .cso, .gz e diretório raiz longo
  const cso=iso=>{const blocks=iso.length/2048,parts=[],index=Buffer.alloc((blocks+1)*4);let pos=0x18+index.length;
    for(let b=0;b<blocks;b++){const z=zlib.deflateRawSync(iso.subarray(b*2048,b*2048+2048));index.writeUInt32LE(pos,b*4);parts.push(z);pos+=z.length}
    index.writeUInt32LE(pos,blocks*4);const h=Buffer.alloc(0x18);h.write('CISO',0,'latin1');h.writeUInt32LE(0x18,4);h.writeBigUInt64LE(BigInt(iso.length),8);h.writeUInt32LE(2048,16);h[20]=1;
    return Buffer.concat([h,index,...parts])};
  const ps2cnf='BOOT2 = cdrom0:\\SLUS_000.00;1\r\n',ps1cnf='BOOT = cdrom:\\SLUS_000.00;1\r\n';
  Object.assign(expect,{
    [put('Conteudo/ps2 comprimido.cso',cso(iso9660({system:'PLAYSTATION',cnf:ps2cnf})))]:'ps2',
    [put('Conteudo/psp comprimido.cso',cso(iso9660({system:'PSP GAME'})))]:'psp',
    [put('Conteudo/ps2 do pcsx2.gz',zlib.gzipSync(iso9660({system:'PLAYSTATION',cnf:ps2cnf})))]:'ps2',
    [put('Conteudo/ps2 raiz longa.iso',iso9660({system:'PLAYSTATION',cnf:ps2cnf,longRoot:true}))]:'ps2',
    [put('PS2/na verdade ps1.bin',iso9660({system:'PLAYSTATION',cnf:ps1cnf,sector:2352,size:3<<20}))]:'ps1',
    [put('PS1/na verdade ps2.iso',iso9660({system:'PLAYSTATION',cnf:ps2cnf}))]:'ps2'
  });
  put('Conteudo/cd solto.chd',chd('CHT2'));              // CD em .chd fora de pasta de console: não identificado
  put('Conteudo/planilha.xlsx',withAt(8192,0,'NES\x1a')); // tipo que nunca é ROM: nem abre
  put('PS1/scph1001.bin',Buffer.alloc(524288));           // BIOS não vira jogo
  // Saturn em cue+bin: o .bin citado no .cue não vira jogo separado.
  put('Bagunça/saturn/jogo saturn (Track 1).bin',withAt(2<<20,0x10,'SEGA SEGASATURN '));
  expect[put('Bagunça/saturn/jogo saturn.cue','FILE "jogo saturn (Track 1).bin" BINARY\r\n  TRACK 01 MODE1/2352\r\n    INDEX 01 00:00:00\r\n')]='saturn';
  // Não são jogos (ou não dá para saber):
  put('Bagunça/README.md','# leia\n'.repeat(5000));               // .md de texto: não é Mega Drive
  put('Bagunça/foto.jpg',Buffer.alloc(30000));
  put('Bagunça/desconhecido.bin',Buffer.alloc(40000));              // .bin sem assinatura: não identificado
  put('Windows/System32/escondido.sfc',Buffer.alloc(4096));           // pasta do sistema: ignorada
  put('Lume/roms/snes/ja na pasta do lume.sfc',Buffer.alloc(4096));   // a pasta do Lume não entra de novo
  put('$RECYCLE.BIN/lixo.gba',Buffer.alloc(4096));

  const progress=[];
  const result=await scanFolder(hd,{skip:[path.join(hd,'Lume','roms')],onProgress:p=>progress.push(p)});
  const got=Object.fromEntries(result.games.map(g=>[g.path,g.console]));
  for(const [file,id] of Object.entries(expect)){
    const key=id==='ps3'?file:file;
    check(path.relative(hd,file)+' → '+id,got[key]===id,got[key]||'não encontrado');
  }
  check('Faixa do .cue não vira jogo separado',!result.games.some(g=>/Track 1\)\.bin$/.test(g.path)));
  check('README.md não vira Mega Drive nem "não identificado"',!result.games.some(g=>/README\.md$/.test(g.path))&&!result.unknown.some(f=>/README\.md$/.test(f)));
  check('Pasta do Windows e lixeira ignoradas',!result.games.some(g=>/System32|RECYCLE/i.test(g.path)));
  check('Pasta do Lume não entra de novo',!result.games.some(g=>/ja na pasta do lume/.test(g.path)));
  check('.bin sem assinatura fica em "não identificados"',result.unknown.some(f=>/desconhecido\.bin$/.test(f)),result.unknown.map(f=>path.relative(hd,f)));
  check('.chd de CD fora de pasta de console fica em "não identificados"',result.unknown.some(f=>/cd solto\.chd$/.test(f)));
  check('.xlsx e BIOS não viram jogo',!result.games.some(g=>/planilha|scph1001/.test(g.path)));
  for(const g of result.games.filter(g=>/Conteudo|na pasta errada|na verdade/.test(g.path)))check('motivo registrado: '+g.file,/conteúdo|cabeçalho/.test(g.how),g.how);
  check('Total de jogos',result.games.length===Object.keys(expect).length,{achados:result.games.length,esperados:Object.keys(expect).length});
  check('Progresso enviado durante o escaneamento',progress.length>0&&progress.at(-1).done,progress.at(-1));
  // Cancelar
  const canceled=await scanFolder(hd,{shouldStop:()=>true});
  check('Cancelar para o escaneamento',canceled.canceled===true&&canceled.games.length===0);
  // Nada foi gravado no "HD"
  const files=[];(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true}))e.isDirectory()?walk(path.join(d,e.name)):files.push(e.name)})(hd);
  check('Nada foi criado na pasta escaneada',files.length===Object.keys(expect).length+1+6+3,files.length);
  fs.rmSync(hd,{recursive:true,force:true});
  console.log(failures?failures+' falha(s).':'TESTE DO ESCANEAMENTO OK');
  process.exit(failures?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
