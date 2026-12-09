// Pacote de capas: conferir, juntar sem perder nada (tools/capas-pacote.mjs) e trocar na release (.github/scripts/trocar-capas.sh, com um gh
// de mentira). Chaves e imagens inventadas.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const K=require('../app/capas-chave.js'),RAIZ=path.join(__dirname,'..','..'),TOOL=path.join(__dirname,'..','tools','capas-pacote.mjs');
const T=fs.mkdtempSync(path.join(os.tmpdir(),'lume-pacote-'));
const jpg=t=>Buffer.concat([Buffer.from('ffd8ffe0','hex'),Buffer.from(t)]);
const id=t=>require('crypto').createHash('sha1').update(t).digest('hex').slice(0,16);
(async()=>{
  const P=await import('../tools/capas-pacote.mjs');
  const faz=(nome,capas,extra={})=>{                     // capas: chave -> texto da imagem
    const d=path.join(T,nome,'desktop','capas');fs.mkdirSync(path.join(d,'img'),{recursive:true});fs.mkdirSync(path.join(T,nome,'ps4'));
    for(const t of Object.values(capas))fs.writeFileSync(path.join(d,'img',id(t)+'.jpg'),jpg(t));
    fs.writeFileSync(path.join(d,'indice.json'),JSON.stringify({v:1,capas:Object.fromEntries(Object.entries(capas).map(([k,t])=>[k,id(t)])),ids:{},gerados:[],...extra}));
    P.gravarPak(path.join(T,nome,'ps4','capas.pak'),new Map(Object.entries(capas).map(([k,t])=>[K.fnv1a64(k),jpg('p:'+t)])));
    return path.join(T,nome);
  };
  const roda=(...a)=>{const r=spawnSync(process.execPath,[TOOL,...a],{encoding:'utf8'});return {code:r.status,txt:r.stdout+r.stderr}};
  const V={'ps4/CUSA90001':'um','ps4/CUSA90002':'dois','rom/snes/jogoteste':'tres'};

  // o pacote novo veio menor (banco perdido) e com outra imagem para um jogo: fica tudo o que já existia, mais o novo
  const antes=faz('antes',V),novo=faz('novo',{'ps4/CUSA90001':'OUTRA','ps4/CUSA90009':'nove'},{gerados:['ps4/CUSA90002','hb/x']});
  fs.writeFileSync(path.join(T,'nada.json'),'[]');
  let r=roda('juntar','--antes',antes,'--novo',novo,'--trocadas',path.join(T,'nada.json'));assert.strictEqual(r.code,0,r.txt);
  const idx=JSON.parse(fs.readFileSync(path.join(novo,'desktop','capas','indice.json'))),pak=P.lerPak(path.join(novo,'ps4','capas.pak'));
  assert.deepStrictEqual(idx.capas,{'ps4/CUSA90001':id('um'),'ps4/CUSA90009':id('nove'),'ps4/CUSA90002':id('dois'),'rom/snes/jogoteste':id('tres')});
  assert.deepStrictEqual(idx.gerados,['hb/x']);
  assert.strictEqual(pak.size,4);assert.ok(pak.get(K.fnv1a64('ps4/CUSA90001')).equals(jpg('p:um')));
  // o dono trocou a capa na Administração: só essa muda
  const n2=faz('novo2',{...V,'ps4/CUSA90001':'do dono','ps4/CUSA90002':'mudou sem querer'});P.juntar({antes,novo:n2,trocadas:['ps4/CUSA90001']});
  const p2=P.lerPak(path.join(n2,'ps4','capas.pak'));assert.ok(p2.get(K.fnv1a64('ps4/CUSA90001')).equals(jpg('p:do dono')));assert.ok(p2.get(K.fnv1a64('ps4/CUSA90002')).equals(jpg('p:dois')));
  // a conferência recusa um pacote que encolheu ou mudou
  assert.throws(()=>P.conferirJuncao({antes,novo:faz('menor',{'ps4/CUSA90001':'um'})}),/perderia 4 e mudaria 0/);
  assert.throws(()=>P.conferirJuncao({antes,novo:faz('mudou',{...V,'ps4/CUSA90002':'x'})}),/mudaria 2/);
  // pacote que não presta derruba a montagem
  const bom=fs.readFileSync(path.join(antes,'ps4','capas.pak'));
  for(const [nome,b] of [['nao-existe',null],['vazio',Buffer.alloc(0)],['cortado',bom.subarray(0,bom.length-3)],['pagina-de-erro',Buffer.from('<html>Not Found</html>')],['sem-capas',Buffer.concat([Buffer.from('LCP1'),Buffer.alloc(12)])]]){
    const f=path.join(T,nome+'.pak');if(b)fs.writeFileSync(f,b);r=roda('confere','--pak',f);assert.strictEqual(r.code,1,nome);assert.match(r.txt,/::error::/);
  }
  assert.strictEqual(roda('confere','--pak',path.join(antes,'ps4','capas.pak'),'--desktop',path.join(antes,'desktop','capas')).code,0);
  assert.strictEqual(roda('confere','--desktop',path.join(T,'nada')).code,1);
  const comLink=faz('link',V);fs.writeFileSync(path.join(comLink,'desktop','capas','descricoes.json'),JSON.stringify({v:1,itens:{a:{url:'magnet:?xt=urn:btih:'+'0'.repeat(40)}}}));
  r=roda('confere','--desktop',path.join(comLink,'desktop','capas'));assert.strictEqual(r.code,1);assert.match(r.txt,/link de download/);

  // ---------- capas grandes (estante do PS4 e do Bartop): a mesma imagem pode melhorar; outra imagem não entra
  const med=(w,h,t)=>{const b=Buffer.from('ffd8ffc000110800000000','hex');b.writeUInt16BE(h,7);b.writeUInt16BE(w,9);return Buffer.concat([b,Buffer.from(t)])};
  const G=(d,o)=>P.gravarPak(path.join(d,'ps4','capas-grandes.pak'),new Map(Object.entries(o).map(([k,b])=>[K.fnv1a64(k),b]))),lerG=d=>P.lerPak(path.join(d,'ps4','capas-grandes.pak'));
  assert.strictEqual(P.pontos(med(360,480,'x')),360*480);
  const ga=faz('ga',V),gn=faz('gn',{...V,'ps4/CUSA90002':'OUTRA','ps4/CUSA90009':'nove'});
  G(ga,{'ps4/CUSA90001':med(240,320,'um'),'ps4/CUSA90002':med(240,320,'dois'),'rom/snes/jogoteste':med(360,480,'tres')});
  G(gn,{'ps4/CUSA90001':med(360,480,'um maior'),'ps4/CUSA90002':med(360,480,'OUTRA'),'rom/snes/jogoteste':med(240,320,'tres menor'),'ps4/CUSA90009':med(200,267,'nove')});
  P.juntar({antes:ga,novo:gn});let g=lerG(gn);const tem=(k,t)=>assert.ok(g.get(K.fnv1a64(k)).toString('latin1').endsWith(t),k+' devia ser '+t);
  tem('ps4/CUSA90001','um maior');tem('ps4/CUSA90002','dois');tem('rom/snes/jogoteste','tres');tem('ps4/CUSA90009','nove');
  assert.throws(()=>{const d=faz('gmenor',V);G(d,{'ps4/CUSA90001':med(240,320,'um')});P.conferirJuncao({antes:ga,novo:d})},/perderia 2 e mudaria 0/);
  const gl=faz('gl',{...V,'ps4/CUSA90009':'nove'});G(gl,{'ps4/CUSA90001':med(360,480,'um maior'),'ps4/CUSA90009':med(360,480,'n'.repeat(500))});
  P.juntar({antes:ga,novo:gl,limite:200});g=lerG(gl);tem('ps4/CUSA90001','um maior');assert.strictEqual(g.size,3,'não cabe: fica o que já estava');
  // a release ainda não tem as grandes: a montagem faz com as do desktop, com as mesmas chaves
  r=roda('grandes','--desktop',path.join(antes,'desktop','capas'),'--pak',path.join(T,'g.pak'));assert.strictEqual(r.code,0,r.txt);
  assert.ok(P.lerPak(path.join(T,'g.pak')).get(K.fnv1a64('ps4/CUSA90001')).equals(jpg('um')));

  // ---------- troca na release
  const rel=path.join(T,'release.json'),bin=path.join(T,'bin');fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin,'gh.js'),`const fs=require('fs'),path=require('path'),F=process.env.REL;let a=JSON.parse(fs.readFileSync(F));const v=process.argv.slice(2),grava=()=>fs.writeFileSync(F,JSON.stringify(a));
if(v[0]==='release'){const f=v[3];if(process.env.FALHA===path.basename(f))process.exit(1);a.push({id:10+Math.max(0,...a.map(s=>s.id)),name:path.basename(f),size:fs.statSync(f).size-(process.env.CORTA===path.basename(f)?1:0),state:'uploaded',txt:fs.readFileSync(f,'utf8')});grava()}
else{const x=v.indexOf('-X'),m=x>0?v[x+1]:'GET',rota=v.find(s=>s.startsWith('repos/')),id=Number(rota.split('/').pop());if(m==='GET')for(const s of a)console.log([s.id,s.name,s.size,s.state].join('\\t'));
else if(m==='DELETE'){a=a.filter(s=>s.id!==id);grava()}else{const n=v[v.indexOf('-f')+1].slice(5);if(process.env.FALHA_NOME===n)process.exit(1);if(a.some(s=>s.name===n))process.exit(1);a.find(s=>s.id===id).name=n;grava()}}`);
  const win=process.platform==='win32',b=p=>p.replace(/\\/g,'/'),u=p=>win?b(p).replace(/^([A-Za-z]):/,(_,d)=>'/'+d.toLowerCase()):p;
  fs.writeFileSync(path.join(bin,'gh'),'#!/bin/bash\nexec "'+b(process.execPath)+'" "'+b(path.join(bin,'gh.js'))+'" "$@"\n',{mode:0o755});
  const bash=win&&['C:/Program Files/Git/bin/bash.exe'].find(f=>fs.existsSync(f))||'bash';
  const sh=(env,...a)=>spawnSync(bash,['-c','PATH="'+u(bin)+':$PATH"; exec bash "$0" "$@"',b(path.join(RAIZ,'.github','scripts','trocar-capas.sh')),...a.map(b)],{encoding:'utf8',env:{...process.env,REL:rel,GITHUB_REPOSITORY:'teste/teste',...env}});
  const NOMES=['capas-desktop.tar','capas.pak','capas-grandes.pak','banco-capas.tar'];
  const inicio=()=>fs.writeFileSync(rel,JSON.stringify(NOMES.map((name,i)=>({id:i+1,name,size:5,state:'uploaded',txt:'velho'}))));
  const ve=()=>Object.fromEntries(JSON.parse(fs.readFileSync(rel)).map(s=>[s.name,s.txt])),novos=NOMES.map(n=>{const p=path.join(T,n);fs.writeFileSync(p,'novo '+n);return p});
  inicio();r=sh({},'trocar',...novos);assert.strictEqual(r.status,0,r.stdout+r.stderr);
  assert.deepStrictEqual(Object.keys(ve()).sort(),NOMES.flatMap(n=>[n,n+'.anterior']).sort());
  assert.strictEqual(ve()['capas.pak'],'novo capas.pak');assert.strictEqual(ve()['capas.pak.anterior'],'velho');
  r=sh({},'trocar',...novos);assert.strictEqual(r.status,0,'segunda troca: '+r.stdout+r.stderr);
  for(const env of [{FALHA:'banco-capas.tar.novo'},{CORTA:'capas.pak.novo'}]){inicio();r=sh(env,'trocar',...novos);assert.notStrictEqual(r.status,0);for(const n of NOMES)assert.strictEqual(ve()[n],'velho','subiu pela metade: o publicado continua')}
  inicio();r=sh({FALHA_NOME:'capas.pak'},'trocar',...novos);assert.notStrictEqual(r.status,0);assert.ok(!ve()['capas.pak']);
  r=sh({},'consertar');assert.strictEqual(r.status,0,r.stderr);assert.strictEqual(ve()['capas.pak'],'velho','troca cortada no meio: volta o anterior');

  // ---------- workflows: sem pacote inteiro não sai instalador, PKG nem imagem
  const wf=n=>fs.readFileSync(path.join(RAIZ,'.github','workflows',n),'utf8');
  assert.match(wf('desktop.yml'),/capas-pacote\.mjs confere --desktop capas/);
  for(const n of ['ps4.yml','ps4-teste.yml','linux.yml'])assert.match(wf(n),/baixar-capas\.sh ps4\/assets\/misc/,n);
  assert.match(fs.readFileSync(path.join(RAIZ,'.github','scripts','baixar-capas.sh'),'utf8'),/for f in capas\.pak capas-grandes\.pak; do node "\$F" confere/);
  for(const n of ['desktop.yml','ps4.yml','linux.yml'])assert.ok(!/sai sem pacote de capas/.test(wf(n)),n+' ainda só avisa');
  assert.match(wf('bartop.yml'),/app0\/assets\/misc\/capas\.pak/);
  assert.match(wf('capas.yml'),/capas-pacote\.mjs juntar[\s\S]*trocar-capas\.sh trocar/);assert.ok(!/upload capas .*--clobber/.test(wf('capas.yml')));
  fs.rmSync(T,{recursive:true,force:true});console.log('test-capas-pacote: ok');
})().catch(e=>{console.error(e);process.exit(1)});
