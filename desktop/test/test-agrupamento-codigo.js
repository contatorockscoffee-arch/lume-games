// 2.8.6: testes do agrupamento da Loja por código do título (app/agrupamento-codigo.js).
// Só dados INVENTADOS (Jogo Teste A/B…, códigos falsos, links example.com e magnet 000…). Rodar: node test/test-agrupamento-codigo.js
const assert=require('assert');
const path=require('path');
const ag=require(path.join(__dirname,'..','app','agrupamento-codigo.js'));
const platforms=require(path.join(__dirname,'..','app','catalog-platforms.js'));

let ok=0,falhas=0;
function caso(nome,fn){try{fn();ok++;console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+e.message)}}
const MAG='magnet:?xt=urn:btih:0000000000000000000000000000000000000000';
const GB=1024**3;
let seq=0;
function jogo(campos){return {id:'teste:'+(++seq),type:'jogos',title:'Jogo Teste',files:[],totalSize:0,...campos}}
const norm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// mesmas regras que o app usa (catalog-sources.js), com o classificador real de plataforma/tipo
const regras={
  plataformas:item=>platforms.classify(item).platforms,
  chavesNome:item=>[item.serial?'serial:'+item.serial:'','title:'+norm(item.title),'preferred:'+norm(item.providerTitle||item.title)].filter(k=>!/:$/.test(k)),
  tipo:item=>ag.tipoPorKind(platforms.classify(item).kind)
};
const grupoDe=(r,item)=>r.grupoDe.get(item.id);
const mesmoGrupo=(r,a,b)=>grupoDe(r,a)===grupoDe(r,b);

console.log('Extração do código');
caso('CUSA no campo serial',()=>assert.strictEqual(ag.codigoDoItem(jogo({serial:'CUSA00001'})).codigo,'CUSA00001'));
caso('CUSA no titleId tem prioridade sobre o nome',()=>{
  const r=ag.codigoDoItem(jogo({titleId:'CUSA00002',title:'Jogo Teste A [CUSA09999]'}));
  assert.strictEqual(r.codigo,'CUSA00002');assert.strictEqual(r.origem,'titleId');
});
caso('CUSA dentro do content-id na URL',()=>{
  const r=ag.codigoDoItem(jogo({title:'Jogo Teste A',files:[{name:'download',url:'https://example.com/pkg/EP0001-CUSA00003_00-JOGOTESTEA000000-A0100-V0100.pkg'}]}));
  assert.strictEqual(r.codigo,'CUSA00003');assert.strictEqual(r.origem,'url');
});
caso('CUSA no nome do arquivo',()=>assert.strictEqual(ag.codigoDoItem(jogo({files:[{name:'Jogo_Teste_CUSA00004_v1.00.pkg'}]})).codigo,'CUSA00004'));
caso('CUSA no dn do magnet',()=>assert.strictEqual(ag.codigoDoItem(jogo({files:[{name:'x',url:MAG+'&dn=Jogo%20Teste%20%5BCUSA00005%5D'}]})).codigo,'CUSA00005'));
caso('PLAS/PCJS também contam',()=>{
  assert.strictEqual(ag.codigoEm('Jogo Teste PLAS00006').codigo,'PLAS00006');
  assert.strictEqual(ag.codigoEm('PCJS00007-Jogo').codigo,'PCJS00007');
});
caso('formatos PS2: SLUS-20946, SLUS_209.46, SCES 50000, slus20946',()=>{
  assert.strictEqual(ag.codigoEm('Jogo Teste (SLUS-00946)').codigo,'SLUS00946');
  assert.strictEqual(ag.codigoEm('SLUS_009.46.iso').codigo,'SLUS00946');
  assert.strictEqual(ag.codigoEm('Jogo Teste SCES 50000').codigo,'SCES50000');
  assert.strictEqual(ag.codigoEm('jogo-teste-slus00946.iso').codigo,'SLUS00946');
  assert.strictEqual(ag.codigoEm('SLUS-009.46').codigo,'SLUS00946');
});
caso('sem código: nada (e números soltos não viram código)',()=>{
  assert.strictEqual(ag.codigoDoItem(jogo({title:'Jogo Teste Z 2',files:[{name:'jogo12345.zip',url:'https://example.com/a/12345.zip'}]})),null);
  assert.strictEqual(ag.codigoEm('XCUSA000011'),null);
  assert.strictEqual(ag.codigoEm('CUSA000011'),null);
});
caso('filmes ficam de fora',()=>assert.strictEqual(ag.codigoDoItem({id:'f',type:'filmes',title:'Filme CUSA00001'}),null));

console.log('Agrupamento');
caso('mesmo código, nomes diferentes → um grupo (id × content-id na URL)',()=>{
  const a=jogo({title:'Jogo Teste A',serial:'CUSA00010',platformHints:'PS4'});
  const b=jogo({title:'Jogo Teste A (Edição Completa) PT-BR',files:[{name:'pkg',url:'https://example.com/EP0001-CUSA00010_00-XXXXXXXXXXXXXXXX.pkg',size:GB}]});
  const r=ag.agrupar([a,b],regras);
  assert.ok(mesmoGrupo(r,a,b));assert.strictEqual(grupoDe(r,a).codigo,'CUSA00010');
});
caso('mesmo nome, códigos diferentes → não junta',()=>{
  const a=jogo({title:'Jogo Teste B',serial:'CUSA00020'}),b=jogo({title:'Jogo Teste B',serial:'CUSA00021'});
  const r=ag.agrupar([a,b],regras);
  assert.ok(!mesmoGrupo(r,a,b));
});
caso('mesmo código PS2 em formatos diferentes → um grupo',()=>{
  const a=jogo({title:'Jogo Teste C',platformHints:'PS2',files:[{name:'Jogo Teste C (SLUS-00930).iso',url:'https://example.com/c.iso',size:GB}]});
  const b=jogo({title:'Outro Nome C',platformHints:'PS2',files:[{name:'SLUS_009.30.Outro.iso',url:'https://example.com/c2.iso',size:GB}]});
  const r=ag.agrupar([a,b],regras);
  assert.ok(mesmoGrupo(r,a,b));assert.strictEqual(grupoDe(r,a).codigo,'SLUS00930');
});
caso('patch e DLC (content-id) se juntam ao jogo base',()=>{
  const base=jogo({title:'Jogo Teste D',serial:'CUSA00040',platformHints:'PS4',files:[{name:'d.pkg',url:'https://example.com/d.pkg',size:3*GB}]});
  const patch=jogo({title:'Jogo Teste D Update',contentKind:'update',version:'1.05',platformHints:'PS4',files:[{name:'EP0001-CUSA00040_00-JOGOTESTED000000-A0105-V0100.pkg',url:'https://example.com/p.pkg',size:GB}]});
  const dlc=jogo({title:'Jogo Teste D - Pacote Extra',contentKind:'dlc',platformHints:'PS4',files:[{name:'dlc',url:'https://example.com/EP0001-CUSA00040_00-JOGOTESTEDDLC001.pkg',size:GB/2}]});
  const r=ag.agrupar([dlc,patch,base],regras);
  assert.ok(mesmoGrupo(r,base,patch)&&mesmoGrupo(r,base,dlc));
  assert.strictEqual(ag.representante(grupoDe(r,base).membros,regras.tipo),base);
});
caso('plataformas diferentes com o mesmo código → não junta',()=>{
  const a=jogo({title:'Jogo Teste E',serial:'CUSA00050',platformHints:'PS4'});
  const b=jogo({title:'Jogo Teste E',serial:'CUSA00050',platformHints:'PS5'});
  const r=ag.agrupar([a,b],regras);
  assert.ok(!mesmoGrupo(r,a,b));
});
caso('plataforma não identificada entra no grupo do código quando ele é de uma plataforma só',()=>{
  const a=jogo({title:'Jogo Teste F',serial:'SLUS00960',platformHints:'PS2'});
  const b=jogo({title:'jogo f',sourceId:'teste-sem-plataforma',files:[{name:'SLUS-009.60.bin',url:'https://example.com/f.bin',size:GB}]});
  const r=ag.agrupar([a,b],regras);
  assert.ok(mesmoGrupo(r,a,b));
});
caso('itens sem código mantêm a regra antiga (nome) e não se misturam com códigos diferentes',()=>{
  const a=jogo({title:'Jogo Teste G'}),b=jogo({title:'Jogo Teste G'}),c=jogo({title:'Jogo Teste H'});
  const r=ag.agrupar([a,b,c],regras);
  assert.ok(mesmoGrupo(r,a,b));assert.ok(!mesmoGrupo(r,a,c));assert.strictEqual(grupoDe(r,a).codigo,null);
});
caso('item sem código com o nome de UM grupo de código entra nele; com dois grupos possíveis, fica sozinho',()=>{
  const x=jogo({title:'Jogo Teste I',serial:'CUSA00070',platformHints:'PS4'}),semCodigo=jogo({title:'Jogo Teste I',platformHints:'PS4'});
  let r=ag.agrupar([x,semCodigo],regras);assert.ok(mesmoGrupo(r,x,semCodigo));
  const y=jogo({title:'Jogo Teste I',serial:'CUSA00071',platformHints:'PS4'});
  r=ag.agrupar([x,y,semCodigo],regras);assert.ok(!mesmoGrupo(r,x,semCodigo)&&!mesmoGrupo(r,y,semCodigo));
});
caso('itens que não são jogos ficam sozinhos',()=>{
  const f1={id:'filme1',type:'filmes',title:'Filme Teste'},f2={id:'filme2',type:'filmes',title:'Filme Teste'};
  const r=ag.agrupar([f1,f2],regras);assert.ok(!mesmoGrupo(r,f1,f2));
});

console.log('Opções e ordem');
const base1=jogo({title:'Jogo Teste J',serial:'CUSA00080',platformHints:'PS4',sourceId:'archive',files:[{name:'j.pkg',url:'https://example.com/j.pkg',size:3.4*GB,source:'original'},{name:'j_meta.txt',url:'https://example.com/j.txt',size:10}]});
const base2=jogo({title:'Jogo Teste J',serial:'CUSA00080',platformHints:'PS4',sourceId:'lume-v2-consolidado',files:[{name:'[TORRENT] 1',url:MAG+'&dn=j',size:3.3*GB,magnet:true},{name:'[TORRENT] 2',url:MAG.replace(/0$/,'1'),size:3.3*GB,magnet:true}]});
const patch103=jogo({title:'Jogo Teste J',contentKind:'update',version:'1.03',platformHints:'PS4',files:[{name:'EP0001-CUSA00080_00-AAAAAAAAAAAAAAAA-A0103-V0100.pkg',url:'https://example.com/p103.pkg',size:GB}]});
const patch105=jogo({title:'Jogo Teste J',contentKind:'update',version:'1.05',platformHints:'PS4',files:[{name:'EP0001-CUSA00080_00-AAAAAAAAAAAAAAAA-A0105-V0100.pkg',url:'https://example.com/p105.pkg',size:GB}]});
const dlcJ=jogo({title:'Jogo Teste J - Fase Bônus',contentKind:'dlc',platformHints:'PS4',files:[{name:'d',url:MAG.replace(/0$/,'2')+'&dn=EP0001-CUSA00080_00-BONUS',size:GB/4,magnet:true}]});
const tema=jogo({title:'Jogo Teste J Tema',contentKind:'theme',platformHints:'PS4',files:[{name:'EP0001-CUSA00080_00-TEMA.pkg',url:'https://example.com/t.pkg',size:1024**2}]});
const todos=[tema,dlcJ,patch103,base1,patch105,base2];   // ordem embaralhada de propósito
const rJ=ag.agrupar(todos,regras);
const fonte=item=>item.sourceId==='archive'?'Archive':'Catálogo';
const lista=ag.opcoes(grupoDe(rJ,base1).membros,{tipo:regras.tipo,fonte});
caso('todas as 6 entradas no mesmo card',()=>assert.strictEqual(grupoDe(rJ,base1).membros.length,6));
caso('ordem: base → patches (mais novo primeiro) → DLC → resto',()=>{
  assert.deepStrictEqual(lista.map(o=>o.tipo),['base','base','base','patch','patch','dlc','outro']);
  assert.deepStrictEqual(lista.filter(o=>o.tipo==='patch').map(o=>o.item.version),['1.05','1.03']);
});
caso('rótulos claros (magnet = Torrent; Archive com tamanho em pt-BR)',()=>{
  assert.strictEqual(lista[0].rotulo,'Jogo base · Archive · 3,4 GB');
  assert.strictEqual(lista[1].rotulo,'Jogo base · Torrent 1 · 3,3 GB');
  assert.strictEqual(lista[2].rotulo,'Jogo base · Torrent 2 · 3,3 GB');
  assert.ok(lista[3].rotulo.startsWith('Patch 1.05 · '));
  assert.ok(lista[5].rotulo.startsWith('DLC · Jogo Teste J - Fase Bônus · Torrent'));
  assert.ok(lista[1].torrent&&!lista[0].torrent);
});
caso('cada opção aponta para UM arquivo do próprio item (HTTP = arquivo principal)',()=>{
  assert.strictEqual(lista[0].file,base1.files[0]);
  for(const o of lista)assert.ok(o.item.files.includes(o.file));
});
caso('resumo do card: 7 opções + Patch + DLC',()=>{
  const s=ag.resumo(grupoDe(rJ,base1).membros,{tipo:regras.tipo});
  assert.strictEqual(s.total,7);assert.deepStrictEqual(s.tags,['Patch','DLC']);
});
caso('representante prefere jogo base e depois capa',()=>{
  const semCapa=jogo({serial:'CUSA00090',platformHints:'PS4'}),comCapa=jogo({serial:'CUSA00090',platformHints:'PS4',cover:'https://example.com/capa.jpg'});
  const dlcCapa=jogo({serial:'CUSA00090',platformHints:'PS4',contentKind:'dlc',title:'Jogo Teste DLC',cover:'https://example.com/dlc.jpg',catalogCover:true});
  assert.strictEqual(ag.representante([dlcCapa,semCapa,comCapa],regras.tipo),comCapa);
});

console.log('Filtros');
caso('um card por código na lista final',()=>{
  const cards=ag.cards(todos,rJ,regras.tipo);
  assert.strictEqual(cards.length,1);assert.strictEqual(cards[0],base1);
});
caso('filtro que esconde o jogo base mas aceita o DLC ainda mostra o card (pelo DLC)',()=>{
  const soDlc=todos.filter(i=>platforms.classify(i).kind==='dlc');
  const cards=ag.cards(soDlc,rJ,regras.tipo);
  assert.strictEqual(cards.length,1);assert.strictEqual(cards[0],dlcJ);
  assert.strictEqual(grupoDe(rJ,cards[0]),grupoDe(rJ,base1));      // o painel do card lista o grupo inteiro
});
caso('filtro de fonte (só torrent) acha o card pelo membro que casa',()=>{
  const soTorrent=todos.filter(i=>(i.files||[]).some(f=>/^magnet:/.test(f.url)));
  const cards=ag.cards(soTorrent,rJ,regras.tipo);
  assert.strictEqual(cards.length,1);assert.strictEqual(cards[0],base2);
});
caso('busca pelo código acha itens que só têm o código no arquivo/URL',()=>{
  const busca='cusa00080';
  const achados=todos.filter(i=>[i.title,i.serial,ag.codigoDoItem(i)?.codigo].join(' ').toLowerCase().includes(busca));
  assert.strictEqual(achados.length,todos.length);
  assert.strictEqual(ag.cards(achados,rJ,regras.tipo).length,1);
});
caso('itens sem grupo/sem código continuam aparecendo um a um',()=>{
  const a=jogo({title:'Jogo Teste K'}),b=jogo({title:'Jogo Teste L'});
  const r=ag.agrupar([a,b],regras);
  assert.deepStrictEqual(ag.cards([a,b],r,regras.tipo),[a,b]);
});

console.log('\n'+ok+' ok, '+falhas+' falha(s)');
process.exit(falhas?1:0);
