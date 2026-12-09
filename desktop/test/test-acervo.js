// A lista do PC em arquivo (acervo.js) e o registro de capas que falharam (capas-falhas.js). Dados inventados.
const assert=require('assert');const fs=require('fs'),os=require('os'),path=require('path');
const {createAcervo}=require('../acervo');const {createCapasFalhas}=require('../capas-falhas');
const T=fs.mkdtempSync(path.join(os.tmpdir(),'lume-acervo-')),arq=n=>path.join(T,n),novo=()=>createAcervo({pasta:()=>T});
const lista=n=>JSON.stringify({formato:1,itens:Array.from({length:n},(_,i)=>({id:'t::'+i,title:'Jogo Teste '+i})),fontes:[],oficial:{}});
try{
  let a=novo();assert.deepStrictEqual(a.ler(),{texto:'',existe:false,aviso:''},'PC novo: nada, sem aviso');
  // mais de 12 mil cards (o localStorage parava em 5 MB) e reabrir
  a.gravar(lista(40000));assert.strictEqual(novo().dados().itens.length,40000);
  a.gravar(lista(3));
  // queda no meio da gravação: sobra o .tmp e a lista continua
  fs.writeFileSync(arq('lista.json.tmp'),lista(9).slice(0,50));assert.strictEqual(novo().dados().itens.length,3);
  // arquivo estragado: abre a cópia anterior, avisa e guarda o estragado
  fs.writeFileSync(arq('lista.json'),'{"itens":[');let r=novo().ler();
  assert.ok(/cópia anterior/.test(r.aviso)&&JSON.parse(r.texto).itens.length===40000);assert.ok(fs.existsSync(arq('lista.json.estragada')));
  // os dois estragados: nunca vira "PC novo" em silêncio
  fs.writeFileSync(arq('lista.anterior.json'),'x');r=novo().ler();assert.ok(r.existe&&!r.texto&&/Não consegui ler/.test(r.aviso));
  // lista incompleta não é gravada; disco cheio vira erro em português e a lista de antes fica
  a=novo();a.gravar(lista(5));assert.throws(()=>a.gravar('{"itens":'),/incompleta/);
  const w=fs.writeSync;fs.writeSync=()=>{throw Object.assign(new Error('x'),{code:'ENOSPC'})};
  try{assert.throws(()=>a.gravar(lista(6)),/disco está cheio/)}finally{fs.writeSync=w}
  assert.strictEqual(novo().dados().itens.length,5);

  // capas que falharam: a espera cresce, continua depois de fechar e respeita o Retry-After do site
  let h=1e12;const abre=()=>createCapasFalhas({arquivo:()=>arq('falhas.json'),agora:()=>h}),U='https://example.com/a.png',V='https://example.com/b.png',X='https://outro.example/c.png';
  let f=abre();f.falhou(U,{status:500});f.gravar();f=abre();assert.strictEqual(f.espera(U),h+600e3);assert.strictEqual(f.espera(V),0);
  h+=601e3;assert.strictEqual(f.espera(U),0);f.falhou(U,{status:500});assert.strictEqual(f.espera(U),h+3600e3,'a segunda espera é maior');
  f.falhou(V,{status:429,retry:'7200'});f.gravar();f=abre();assert.strictEqual(f.espera('https://example.com/nova.png'),h+7200e3,'o site pediu para esperar: vale para as outras capas dele');
  assert.strictEqual(f.espera(X),0,'e não para outro site');
  f.funcionou(U);f.gravar();assert.ok(!fs.readFileSync(arq('falhas.json'),'utf8').includes('example'),'sem endereço no arquivo');
  console.log('test-acervo: ok');
}finally{fs.rmSync(T,{recursive:true,force:true})}
