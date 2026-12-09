// 2.8.0 — chave de capa (a MESMA no Lume desktop e no Lume PS4, para o mesmo banco servir os dois).
// Formato completo: FORMATO-PACOTE-CAPAS.md (na raiz do projeto).
//   ROM:                 rom/<console>/<nome normalizado>      <console> = id do retro-consoles.js (nes, snes, megadrive, ps1...)
//   PS4/PKG:             ps4/<TITLE_ID>                         ex.: ps4/CUSA12345
//   PS4 sem código:      rom/ps4/<nome normalizado>             3.1.2; o nome já passou por nomeDoJogo
//   PS1/PS2 com serial:  serial/<SERIAL>                        maiúsculas, só A-Z0-9 (SLUS-00001 -> SLUS00001)
//   homebrew/emulador:   hb/<slug>                              minúsculas, a-z0-9 e "-"
//   capa do catálogo:    url/<FNV-1a 64 do endereço, 16 hex>    2.9.10; capa enviada ao servidor vale de /catalog/capa/ em diante
// Nome normalizado: 1) tira todo grupo (...) e [...]; 2) tira acentos; 3) minúsculas; 4) "&" vira " and ";
//   5) separa em palavras a-z0-9; 6) a palavra "the" some; 7) palavra inteira ii..x vira 2..10; 8) junta tudo sem separador.
//   (igual ao loose() de tools/buscar-capas.mjs e ao lume_capas_norm do PS4)
// FNV-1a 64 bits (UTF-8) da chave é o que o capas.pak do PS4 usa para achar a imagem.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.capasChave=factory();
})(typeof self!=='undefined'?self:this,function(){
  const ROMAN={ii:'2',iii:'3',iv:'4',v:'5',vi:'6',vii:'7',viii:'8',ix:'9',x:'10'};
  function normName(name){
    let s=String(name==null?'':name).replace(/\s*[(\[][^)\]]*[)\]]/g,' ');
    s=s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/&/g,' and ');
    return s.split(/[^a-z0-9]+/).filter(Boolean).filter(w=>w!=='the').map(w=>ROMAN[w]||w).join('');
  }
  const stripExt=n=>String(n||'').replace(/\.[A-Za-z0-9]{1,5}$/,'');
  const alnum=v=>String(v==null?'':v).toUpperCase().replace(/[^A-Z0-9]/g,'');
  const slug=v=>String(v==null?'':v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  const rom=(consoleId,name)=>{const n=normName(name);return consoleId&&n?'rom/'+consoleId+'/'+n:''};
  const ps4=id=>{const a=alnum(id);return a?'ps4/'+a:''};
  const serial=id=>{const a=alnum(id);return a?'serial/'+a:''};
  const hb=id=>{const s=slug(id);return s?'hb/'+s:''};
  // plataforma do catalog-platforms.js -> id do retro-consoles.js
  const PLATFORM_TO_CONSOLE={nes:'nes',snes:'snes',n64:'n64',gb:'gb',gbc:'gbc',gba:'gba',nds:'nds',n3ds:'3ds',gc:'gamecube',wii:'wii',wiiu:'wiiu',
    md:'megadrive',sms:'mastersystem',gg:'gamegear',saturn:'saturn',dc:'dreamcast',ps1:'ps1',ps2:'ps2',ps3:'ps3',psp:'psp',
    pce:'pcengine',a2600:'atari2600',a5200:'atari5200',a7800:'atari7800',arcade:'arcade',xbox:'xbox',switch:'switch'};
  const consoleOf=platform=>PLATFORM_TO_CONSOLE[platform]||'';
  // item da Loja/biblioteca -> chave. {tipo:'rom'|'jogo'|'hb', plataforma, console, nome, serial, id}
  function keyFor(it){
    const s=alnum(it.serial);
    if(it.tipo==='hb')return hb(s||it.id||it.nome);
    if(/^CUSA\d{5}$/.test(s))return ps4(s);
    if(it.tipo==='rom')return rom(it.console||consoleOf(it.plataforma),it.nome);
    if(s&&['ps1','ps2'].includes(it.plataforma||it.console))return serial(s);
    // 3.1.2: jogo de PS4 sem código nenhum (lista feita de arquivos): rom/ps4/<nome do jogo>; o PS4 procura a mesma (main.cpp capasKeys)
    if(it.tipo==='jogo'&&!s&&(it.plataforma==='ps4'||it.console==='ps4'))return rom('ps4',it.nome);
    return rom(it.console||consoleOf(it.plataforma),it.nome);
  }
  // FNV-1a de 64 bits sobre os bytes UTF-8 da chave. Devolve BigInt.
  function fnv1a64(key){
    let h=0xcbf29ce484222325n;const bytes=typeof TextEncoder!=='undefined'?new TextEncoder().encode(String(key)):Buffer.from(String(key),'utf8');
    for(const b of bytes){h^=BigInt(b);h=(h*0x100000001b3n)&0xffffffffffffffffn}
    return h;
  }
  const hashHex=key=>fnv1a64(key).toString(16).padStart(16,'0');
  const url=u=>{const s=String(u||''),i=s.indexOf('/catalog/capa/');return i>=0?'url/'+hashHex(s.slice(i)):/^https?:\/\//.test(s)?'url/'+hashHex(s):''};
  // 3.1.1 — listas montadas a partir de arquivos trazem o NOME DO ARQUIVO como título ("Jogo.Teste.CUSA90001.v1.02.Update.pkg").
  // Para achar a capa vale só o nome do jogo; o código (CUSA, SLUS…) que estiver no nome também serve.
  const SERIAL_RE=/(?<![A-Za-z0-9])(CUSA|PPSA|PCAS|PCSA|PCSB|PCSE|PCSF|PCSG|PCSH|SLUS|SCUS|SLES|SCES|SLPS|SLPM|SCPS|SCAJ|SLKA|SCKA|BLUS|BLES|BLJM|BCUS|BCES|BCAS|NPUB|NPEB|NPJB|ULUS|ULES|ULJM|UCUS|UCES|NPJH)[-_ .]?(\d{5})(?!\d)/i;
  function serialDoTexto(...textos){
    for(const t of textos.flat()){const m=SERIAL_RE.exec(String(t||''));if(m)return (m[1]+m[2]).toUpperCase()}
    return '';
  }
  const EXTENSOES='pkg|iso|bin|cue|chd|cso|pbp|ecm|img|mdf|mds|nrg|ccd|zip|7z|rar|tar|gz|nes|fds|unf|sfc|smc|fig|swc|z64|n64|v64|gb|gbc|gba|nds|3ds|cia|cci|cxi|sms|gg|md|gen|smd|32x|pce|sgx|a26|a52|a78|lnx|ws|wsc|ngp|ngc|gdi|cdi|wbfs|wad|rvz|gcm|gcz|ciso|wia|xci|nsp|wud|wux|rpx|xiso|elf|self';
  const FIM=new RegExp('(?:\\.part\\d+\\.rar|\\.(?:zip|7z|rar)\\.\\d{3}|\\.r\\d{2}|\\.(?:'+EXTENSOES+'))$','i');
  // palavras que vêm do arquivo e não do nome do jogo (versão, região, formato, console)
  const SOBRA=/(?<![A-Za-z0-9])(?:v\s?\d+(?:[.,]\d+)+[a-z]?|v\d{4}|a\d{4}|\d{2}\.\d{2}|fw\s?\d+(?:\.\d+)?|update|patch|backport(?:ed)?|fake|fpkg|pkg|ps[1-5]|psx|usa|eur|jpn|pal|ntsc(?:-[uj])?|multi\d*|repack|fixed|full|dlc|unlock(?:ed)?)(?![A-Za-z0-9])/gi;
  function nomeDoJogo(raw){
    const original=String(raw==null?'':raw).trim();
    let s=original;
    for(let i=0;i<3&&FIM.test(s);i++)s=s.replace(FIM,'');
    const semEspaco=!/\s/.test(s);                               // "Jogo.Teste" e "Jogo_Teste": o ponto separa as palavras
    s=s.replace(/\s*[([{][^)\]}]*[)\]}]/g,' ').replace(new RegExp(SERIAL_RE.source,'gi'),' ').replace(SOBRA,' ');
    if(semEspaco)s=s.replace(/[._-]+/g,' ');
    s=s.replace(/_/g,' ').replace(SOBRA,' ');
    s=s.replace(/\s{2,}/g,' ').replace(/^[\s\-–:,.+]+|[\s\-–:,+]+$/g,'').trim();
    return s||original;
  }
  return {url,normName,stripExt,alnum,slug,rom,ps4,serial,hb,PLATFORM_TO_CONSOLE,consoleOf,keyFor,fnv1a64,hashHex,serialDoTexto,nomeDoJogo};
});
