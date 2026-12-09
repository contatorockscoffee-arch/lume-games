// 3.1.4 — "Apagar do disco": só dentro da pasta do Lume, recusa ../ e atalhos, leva .part, não toca nos saves.
// Pasta temporária e arquivos inventados (Jogo Teste).
const assert=require('assert');const fs=require('fs');const os=require('os');const path=require('path');
const {apagarDoDisco,alvoDoJogo,alvoDaCopia}=require('../apagar-disco');
const ler=(...p)=>fs.readFileSync(path.join(...p),'utf8');
(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lume-apagar-'));
  const lume=path.join(tmp,'Lume Games Data'),roms=path.join(lume,'roms'),fora=path.join(tmp,'fora'),dados=path.join(tmp,'userData','retro');
  for(const d of [path.join(roms,'snes'),path.join(roms,'psx'),path.join(lume,'homebrew'),fora,path.join(dados,'saves','snes')])fs.mkdirSync(d,{recursive:true});
  const save=path.join(dados,'saves','snes','Jogo Teste.srm');fs.writeFileSync(save,'save');
  const opc={protegidos:[dados]};

  // arquivo + sobras .part
  const rom=path.join(roms,'snes','Jogo Teste.sfc');fs.writeFileSync(rom,'x');fs.writeFileSync(rom+'.part','p');fs.writeFileSync(rom+'.part.json','{}');
  const r=await apagarDoDisco(rom,[lume],opc);
  assert.ok(r.ok);assert.ok(!fs.existsSync(rom)&&!fs.existsSync(rom+'.part')&&!fs.existsSync(rom+'.part.json'),'arquivo e .part somem');
  assert.strictEqual(ler(save),'save','save fica');

  // pasta extraída (Meu Acervo - ... / Extraído) leva a pasta da operação
  const op=path.join(lume,'homebrew','Meu Acervo - abc123'),ext=path.join(op,'Extraído');
  fs.mkdirSync(path.join(ext,'sub'),{recursive:true});fs.mkdirSync(path.join(op,'Volumes'));
  fs.writeFileSync(path.join(ext,'sub','a.bin'),'1');fs.writeFileSync(path.join(op,'Volumes','v.7z'),'2');
  assert.strictEqual(alvoDaCopia({path:ext,files:[{relative:'sub/a.bin',size:1}]}),op);
  assert.strictEqual(alvoDaCopia({path:rom,size:1}),rom);
  await apagarDoDisco(alvoDaCopia({path:ext,files:[{}]}),[lume],opc);
  assert.ok(!fs.existsSync(op),'pasta extraída some');

  // disco .cue em subpasta: cue + faixas, e a subpasta vazia sai
  const disco=path.join(roms,'psx','Jogo Teste CD');fs.mkdirSync(disco);
  fs.writeFileSync(path.join(disco,'a.cue'),'FILE "a.bin" BINARY\n  TRACK 01 MODE2/2352\n');fs.writeFileSync(path.join(disco,'a.bin'),'b');
  await apagarDoDisco(path.join(disco,'a.cue'),[lume],opc);
  assert.ok(!fs.existsSync(disco),'cue, faixa e subpasta somem');
  assert.ok(fs.existsSync(path.join(roms,'psx')),'a pasta do console fica');

  // fora da pasta, ../, a raiz, atalho, saves
  const alheio=path.join(fora,'Alheio.sfc');fs.writeFileSync(alheio,'z');
  await assert.rejects(apagarDoDisco(alheio,[lume],opc),/dentro das pastas/);
  await assert.rejects(apagarDoDisco(path.join(roms,'snes')+path.sep+'..'+path.sep+'..'+path.sep+'..'+path.sep+'fora'+path.sep+'Alheio.sfc',[lume],opc),/\.\./);
  await assert.rejects(apagarDoDisco(lume,[lume],opc),/dentro das pastas/,'a raiz inteira não');
  await assert.rejects(apagarDoDisco('Jogo Teste.sfc',[lume],opc),/inválido/);
  await assert.rejects(apagarDoDisco(save,[lume,dados],opc),/saves/);
  await assert.rejects(apagarDoDisco(path.join(tmp,'userData'),[tmp],opc),/saves/,'pasta que contém os saves não');
  assert.ok(fs.existsSync(alheio)&&fs.existsSync(save));
  try{
    fs.mkdirSync(path.join(roms,'snes'),{recursive:true});fs.symlinkSync(fora,path.join(roms,'snes','atalho'),'junction');
    await assert.rejects(apagarDoDisco(path.join(roms,'snes','atalho'),[lume],opc),/atalho/);
    await assert.rejects(apagarDoDisco(path.join(roms,'snes','atalho','Alheio.sfc'),[lume],opc),/dentro das pastas/,'atalho que escapa');
    assert.ok(fs.existsSync(alheio),'o que está atrás do atalho fica');
  }catch(e){if(e.code!=='EPERM'&&e.code!=='EACCES')throw e}

  // já não existe: tudo bem
  assert.ok((await apagarDoDisco(path.join(roms,'snes','Nada.sfc'),[lume],opc)).ok);

  // jogos de pasta escaneada nunca; PS3 apaga a pasta do jogo
  assert.strictEqual(alvoDoJogo({path:alheio,source:fora,console:'snes'}),null);
  const eb=path.join(roms,'ps3','Jogo Teste','PS3_GAME','USRDIR','EBOOT.BIN');fs.mkdirSync(path.dirname(eb),{recursive:true});fs.writeFileSync(eb,'e');
  assert.strictEqual(alvoDoJogo({path:eb,console:'ps3'}),path.join(roms,'ps3','Jogo Teste'));
  await apagarDoDisco(alvoDoJogo({path:eb,console:'ps3'}),[lume],opc);
  assert.ok(!fs.existsSync(path.join(roms,'ps3','Jogo Teste')));

  // a tela tem a opção nos três lugares
  const app=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  for(const f of ['app/opcoes.js','app/retro-ui.js','app/downloads.js'])assert.ok(app(f).includes('Apagar do disco'),'falta a opção em '+f);
  assert.ok(app('app/retro-ui.js').includes('Não dá para desfazer.')&&app('main.js').includes("'delete-local-copy'")&&app('retro.js').includes("'retro-delete-game'"));
  fs.rmSync(tmp,{recursive:true,force:true});
  console.log('test-apagar-disco-314: ok');
})().catch(e=>{console.error(e);process.exit(1)});
