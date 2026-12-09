// "Minhas contas" (cloud/ligacoes.js): servidor de verdade numa pasta temporária, contas inventadas.
// Uso: node cloud/test-ligacoes.mjs
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const {nuvem,espera}=createRequire(import.meta.url)('../desktop/test/servidor-nuvem.js');
let falhas=0;const step=(nome,ok,d)=>{if(!ok)falhas++;console.log(ok?'OK   ':'FALHA',nome,ok?'':JSON.stringify(d)?.slice(0,500))};
const nv=await nuvem();
try{
  const p=(m,r,token,body)=>nv.pede(m,r,{token,body});
  const [casa,sala,loja,fora]=[await nv.conta('casa'),await nv.conta('sala'),await nv.conta('loja'),await nv.conta('fora')];
  const card=(n,o={})=>({t:1,v:{title:'Jogo Teste '+n,type:'jogos',serial:'CUSA9000'+n,files:[{name:n+'.pkg',url:'https://example.com/'+n+'.pkg',size:n}],_p:'pkg|jogo|ps4',...o}});
  const jpg=Buffer.from([0xff,0xd8,0xff,0xe0,7,7,7,7]),capa=(await(await fetch(nv.url+'/conta/capa',{method:'PUT',headers:{authorization:'Bearer '+casa},body:jpg})).json()).capa;
  await p('POST','/conta/catalogo',casa,{base:0,mudancas:{'c:a':card(1),'c:b':card(2),'x:b':{t:1,v:{nome:'Jogo Teste 2'}},'k:a':{t:1,v:{capa}},'s:fonte':{t:1,v:{title:'Fonte Teste'}},'f:catalog:a':{t:1,v:{title:'Favorito'}}}});
  await p('POST','/conta/catalogo',sala,{base:0,mudancas:{'c:meu':card(5)}});
  const nomes=async tk=>Object.values((await p('GET','/conta/ps4/jogos.json',tk)).DATA||{}).map(x=>x.name).sort().join();
  const ps4Casa=await nv.aparelho(casa,'PS4 casa'),ps4Sala=await nv.aparelho(sala,'PS4 sala'),ps4Fora=await nv.aparelho(fora,'PS4 de fora');
  let r;

  step('antes de ligar, cada conta só vê a própria lista',await nomes(ps4Casa)==='Jogo Teste 1'&&await nomes(ps4Sala)==='Jogo Teste 5'&&await nomes(ps4Fora)==='',await nomes(ps4Fora));
  r=await p('POST','/conta/contas/ligar',sala,{codigo:'AAAA-AAAA'});step('código errado não liga',r.status===404&&await nomes(ps4Sala)==='Jogo Teste 5',r);
  const dono=JSON.parse(Buffer.from(casa.split('.')[0],'base64url')).sub;
  const tentativas=[];for(const c of ['casa@teste.invalid',dono,'casa',''])tentativas.push((await p('POST','/conta/contas/ligar',loja,{codigo:c})).status);
  step('e-mail, id ou nome não ligam',tentativas.every(s=>s===404),tentativas);
  r=await p('POST','/conta/contas/codigo',ps4Casa);step('aparelho não cria código',r.status===403,r);
  step('sem sessão: 401',(await p('POST','/conta/contas/codigo')).status===401&&(await p('GET','/conta/contas')).status===401);

  const velho=(await p('POST','/conta/contas/codigo',casa)).codigo,novo=(await p('POST','/conta/contas/codigo',casa)).codigo;
  step('código de 8 letras; no disco só o resumo dele',/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(novo)&&!fs.readFileSync(path.join(nv.dir,'catalogo','ligacoes.json'),'utf8').includes(novo.replace('-','')),novo);
  step('código novo cancela o anterior',(await p('POST','/conta/contas/ligar',sala,{codigo:velho})).status===404);
  r=await p('POST','/conta/contas/ligar',casa,{codigo:novo});step('a própria conta não usa o código dela',r.status===409,r);
  const marcaAntes=(await p('GET','/conta/ps4/estado.json',ps4Sala)).marca;
  r=await p('POST','/conta/contas/ligar',sala,{codigo:novo.toLowerCase().replace('-',' ')});step('código certo liga (letra minúscula e espaço valem)',r.status===200,r);
  step('código já usado não liga outra conta',(await p('POST','/conta/contas/ligar',fora,{codigo:novo})).status===404);

  const est=await p('GET','/conta/ps4/estado.json',ps4Sala);
  step('PS4 da conta ligada recebe a lista da principal, com marca diferente',await nomes(ps4Sala)==='Jogo Teste 1'&&est.marca!==marcaAntes&&est.de==='casa@teste.invalid',est);
  step('e a capa escolhida',(await fetch(nv.url+capa,{headers:{authorization:'Bearer '+ps4Sala}})).status===200&&(await fetch(nv.url+capa,{headers:{authorization:'Bearer '+ps4Fora}})).status===404);
  r=await p('GET','/conta/catalogo',sala);step('o PC recebe cards, removidos e capas; fontes e favoritos da principal não',Object.keys(r.registros).sort().join()==='c:a,c:b,k:a,x:b',Object.keys(r.registros));
  step('conta de fora continua sem nada',await nomes(ps4Fora)===''&&Object.keys((await p('GET','/conta/catalogo',fora)).registros).length===0);

  const recusas=[];for(const [m,rota,b] of [['POST','/conta/catalogo',{base:1,mudancas:{'c:a':{t:9e15,v:null}}}],['POST','/conta/catalogo/voltar',{versao:1}],['GET','/conta/catalogo/copias'],['GET','/conta/catalogo/substituidas'],['PUT','/conta/capa',{a:1}]])recusas.push((await p(m,rota,sala,b)).status);
  recusas.push((await p('POST','/conta/catalogo',ps4Sala,{base:1,mudancas:{'c:a':{t:1,v:null}}})).status);
  step('a conta ligada não muda a lista (nem o PS4 dela)',recusas.every(s=>s===403)&&(await p('GET','/conta/catalogo',casa)).versao===1,recusas);
  r=await p('POST','/conta/catalogo',sala,{base:1,mudancas:{}});step('a recusa diz qual conta muda a lista',/casa@teste\.invalid/.test(r.error),r);

  step('sem corrente: quem recebe não cria código',(await p('POST','/conta/contas/codigo',sala)).status===409);
  const deLoja=(await p('POST','/conta/contas/codigo',loja)).codigo;
  step('sem corrente nem volta: a principal não vira seguidora',(await p('POST','/conta/contas/ligar',casa,{codigo:deLoja})).status===409);
  step('uma conta não segue duas',(await p('POST','/conta/contas/ligar',sala,{codigo:deLoja})).status===409);

  // aparelhos por conta: um em dia, outro desligado
  await p('POST','/conta/catalogo/recebido',ps4Casa,{marca:(await p('GET','/conta/ps4/estado.json',ps4Casa)).marca,versao:1,itens:1,tipo:'ps4'});
  r=await p('GET','/conta/catalogo/aparelhos',casa);
  step('aparelhos separados por conta: um em dia, o desligado espera',r.aparelhos.length===1&&r.aparelhos[0].emDia===true&&r.contas.length===1&&r.contas[0].conta==='sala@teste.invalid'&&r.contas[0].aparelhos[0].nome==='PS4 sala'&&r.contas[0].aparelhos[0].emDia===false,r);
  step('da outra conta não aparece mais nada',Object.keys(r.contas[0]).sort().join()==='aparelhos,conta'&&Object.keys(r.contas[0].aparelhos[0]).sort().join()==='emDia,nome,recebeu,tipo,visto',r.contas);
  for(let v=1;v<4;v++)await p('POST','/conta/catalogo',casa,{base:v,mudancas:{['c:n'+v]:card(5+v)}});
  step('desligado por três versões: pula direto para a última',await nomes(ps4Sala)==='Jogo Teste 1,Jogo Teste 6,Jogo Teste 7,Jogo Teste 8',await nomes(ps4Sala));
  await p('POST','/conta/catalogo/recebido',ps4Sala,{marca:(await p('GET','/conta/ps4/estado.json',ps4Sala)).marca,versao:4,itens:4,tipo:'ps4'});
  r=await p('GET','/conta/catalogo/aparelhos',casa);step('depois de receber fica em dia; o outro, não',r.contas[0].aparelhos[0].emDia&&!r.aparelhos[0].emDia,r);
  r=await p('GET','/conta/catalogo/aparelhos',sala);step('a conta ligada só vê os aparelhos dela',r.aparelhos.length===1&&r.aparelhos[0].nome==='PS4 sala'&&!r.contas.length,r);
  r=await p('GET','/conta/contas',sala);step('e sabe qual conta muda a lista, sem ver as outras',r.principal.conta==='casa@teste.invalid'&&!r.recebem.length,r);
  step('nada foi publicado para todos',(await p('GET','/catalog')).versao===0);

  await nv.ligar();step('a ligação continua depois de reiniciar o servidor',(await p('GET','/conta/contas',casa)).recebem.length===1);
  const id=(await p('GET','/conta/contas',casa)).recebem[0].id;
  step('conta de fora não desliga a dos outros',(await p('POST','/conta/contas/desligar',fora,{id})).status===404&&(await p('POST','/conta/contas/desligar',fora)).status===404);
  r=await p('POST','/conta/contas/desligar',sala);
  step('desligou: some a lista da principal e volta a própria, intacta',r.status===200&&await nomes(ps4Sala)==='Jogo Teste 5'&&Object.keys((await p('GET','/conta/catalogo',sala)).registros).join()==='c:meu',await nomes(ps4Sala));
  step('a capa da principal também não abre mais',(await fetch(nv.url+capa,{headers:{authorization:'Bearer '+ps4Sala}})).status===404);
  step('a conta volta a mudar a própria lista',(await p('POST','/conta/catalogo',sala,{base:1,mudancas:{'c:outro':card(9)}})).status===200);
  r=await p('POST','/conta/contas/ligar',loja,{codigo:(await p('POST','/conta/contas/codigo',casa)).codigo});
  const idLoja=(await p('GET','/conta/contas',casa)).recebem[0]?.id;
  step('a principal também desliga',r.status===200&&(await p('POST','/conta/contas/desligar',casa,{id:idLoja})).status===200&&!(await p('GET','/conta/contas',loja)).principal,r);

  await nv.ligar({LUME_LIGACAO_VALIDADE_MS:'300'});
  const vence=(await p('POST','/conta/contas/codigo',casa)).codigo;await espera(500);
  step('código vencido não liga',(await p('POST','/conta/contas/ligar',sala,{codigo:vence})).status===404);
  const s=[];for(let i=0;i<7;i++)s.push((await p('POST','/conta/contas/ligar',sala,{codigo:'ZZZZ-ZZZ'+i})).status);
  step('muitas tentativas na mesma conta: 429',s.at(-1)===429,s);
}catch(e){falhas++;console.error(e)}
finally{await nv.fim()}
console.log(falhas?'test-ligacoes: '+falhas+' falha(s)':'test-ligacoes: ok');process.exit(falhas?1:0);
