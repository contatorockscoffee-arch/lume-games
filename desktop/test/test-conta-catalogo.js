// Catálogo da conta no Desktop (acervo.js + conta-catalogo.js) contra o cloud/server.js de verdade. Dois "PCs", dados inventados.
const fs=require('fs'),os=require('os'),path=require('path');
const {createAcervo}=require('../acervo');
const {createContaCatalogo,juntar}=require('../conta-catalogo');
const {createCloudSync}=require('../cloud-sync');
const {nuvem}=require('./servidor-nuvem');
let falhas=0;const ok=(n,c,d)=>{if(!c)falhas++;console.log(c?'OK   ':'FALHA',n,c||d===undefined?'':JSON.stringify(d)?.slice(0,500))};
const MAG='magnet:?xt=urn:btih:'+'0'.repeat(40);
const card=(n,e={})=>({id:'t::'+n,sourceId:'t',title:'Jogo Teste '+n,type:'jogos',serial:'CUSA9'+String(n).padStart(4,'0'),version:'1.00',cover:'',files:[{name:n+'.pkg',url:MAG+'&dn='+n,size:n}],addedAt:n,_p:'pkg|jogo|ps4',_r:1,...e});
const JPG=Buffer.from([0xff,0xd8,0xff,0xe0,9,9,9]);

(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lume-conta-')),n=await nuvem();
  let t0=0;
  function pc(nome,token,dif=0){
    const dir=path.join(tmp,nome);fs.mkdirSync(path.join(dir,'cloud'),{recursive:true});
    const entrar=t=>fs.writeFileSync(path.join(dir,'cloud','conta.json'),JSON.stringify({apiUrl:n.url,token:t,email:'x'}));
    entrar(token);let rede=true;
    const novo=()=>{
      const ac=createAcervo({pasta:()=>path.join(dir,'acervo')});ac.ler();
      const cloud=createCloudSync({app:{getPath:()=>dir},ipcMain:{handle(){}},fetchImpl:(...a)=>rede?fetch(...a):Promise.reject(new Error('sem rede'))});
      const c=createContaCatalogo({pasta:()=>path.join(dir,'acervo'),cloud,lista:()=>ac.dados(),guarda:ac,agora:()=>Date.now()+dif+(t0+=2),esperaEnvio:1e8,nomePc:()=>nome});
      const p={nome,dir,ac,c,entrar:t=>{entrar(t);return novo()},reabrir:()=>{c.parar();return novo()},rede:v=>{rede=v},
        itens:()=>ac.dados()?.itens||[],item:i=>p.itens().find(x=>x.id==='t::'+i),
        grava(itens,fontes=ac.dados()?.fontes||[]){ac.gravar(JSON.stringify({formato:1,itens,fontes,oficial:{}}));c.observar()},
        edita(i,m){p.grava(p.itens().map(x=>x.id==='t::'+i?{...x,...m}:x))},
        // o que a tela faz quando chega mudança
        async aplica(){const l=c.pegar();let itens=p.itens(),fontes=ac.dados()?.fontes||[];for(const {k,v} of l){const id=k.slice(2);if(k[0]==='c'){itens=itens.filter(x=>x.id!==id);if(v)itens.push({...v,id})}if(k[0]==='x'&&v)itens=itens.filter(x=>x.id!==id);if(k[0]==='s'){fontes=fontes.filter(f=>f.id!==id);if(v)fontes.push({...v,id})}}
          ac.gravar(JSON.stringify({formato:1,itens,fontes,oficial:{}}));await c.aplicado(l.map(x=>x.k));return l},
        async sinc(){const r=await c.sincronizar();await p.aplica();return r}};
      return p;
    };
    return novo();
  }
  try{
    // junção pura
    const b={t:1,v:{a:1,b:1}};
    let j=juntar(b,{t:5,v:{a:2,b:1}},{t:6,v:{a:1,b:2}});
    ok('campos diferentes se juntam sem perder nada',j.v.a===2&&j.v.b===2&&!j.perdeu,j);
    j=juntar(b,{t:5,v:{a:2,b:1}},{t:6,v:{a:3,b:1}});
    ok('mesmo campo: vale o mais novo e o outro é guardado',j.v.a===3&&j.perdeu.v.a===2,j);
    j=juntar(null,{t:1,v:{a:'',b:'x'}},{t:1,v:{a:'y',b:''}});
    ok('primeira vez: campo vazio não apaga o preenchido',j.v.a==='y'&&j.v.b==='x'&&!j.perdeu,j);

    const ana=await n.conta('ana'),bia=await n.conta('bia');
    let A=pc('pc-a',ana),B=pc('pc-b',ana,-3*3600e3);     // relógio do PC B atrasado 3 horas
    // B tem poucos cards e envia primeiro; A tem a lista cheia
    B.grava([card(1,{title:'Nome do PC B'}),card(90001)]);await B.sinc();
    A.grava(Array.from({length:12500},(_,i)=>card(i)),[{id:'https://example.com/lista.json',title:'Lista Teste',type:'auto',syncedAt:1}]);
    await A.sinc();
    ok('primeira vez: a lista cheia não é trocada pela pequena; as duas se juntam',A.itens().length===12501&&A.item(90001),A.itens().length);
    ok('no empate de datas vale o PC com a lista mais cheia',A.item(1).title==='Jogo Teste 1',A.item(1));
    await B.sinc();
    ok('o outro PC recebe a lista inteira e as fontes',B.itens().length===12501&&B.ac.dados().fontes[0]?.title==='Lista Teste',B.itens().length);
    ok('o nome que perdeu ficou no histórico',(await B.c.pedido('substituidas')).substituidas.some(s=>s.v.title==='Nome do PC B'));
    const v0=A.c.estado().versao;await A.sinc();await B.sinc();await A.sinc();
    ok('sem mudança, nada é enviado de novo',A.c.estado().versao===v0&&B.c.estado().versao===v0,[v0,A.c.estado().versao]);

    // edições nos dois PCs, um deles sem internet e fechado no meio
    A.edita(5,{title:'Editado no A'});B.rede(false);B.edita(5,{version:'2.00'});B.edita(6,{title:'Editado no B sem internet'});
    let r=await B.c.sincronizar();
    ok('sem internet: avisa em português e guarda a fila',/Sem internet/.test(r.erro)&&B.c.estado().pendentes===2,r);
    B=B.reabrir();
    ok('a fila sobrevive a fechar o app',B.c.estado().pendentes===2);
    await A.sinc();B.rede(true);await B.sinc();await A.sinc();
    ok('edições de campos diferentes do mesmo card se juntam',[A,B].every(p=>p.item(5).title==='Editado no A'&&p.item(5).version==='2.00'&&p.item(6).title==='Editado no B sem internet'),[A.item(5),B.item(5)]);
    A.edita(7,{title:'A primeiro'});B.edita(7,{title:'B depois'});await B.sinc();await A.sinc();await B.sinc();
    ok('mesmo campo: vale a edição mais nova, mesmo com o relógio do outro PC errado',[A,B].every(p=>p.item(7).title==='B depois'),[A.item(7).title,B.item(7).title]);
    await Promise.all([1,2,3].map(i=>{A.edita(20+i,{title:'Junto A '+i});B.edita(30+i,{title:'Junto B '+i});return Promise.all([A.c.sincronizar(),B.c.sincronizar()])}));
    await A.sinc();await B.sinc();await A.sinc();
    ok('os dois enviando ao mesmo tempo: nenhuma edição se perde',[A,B].every(p=>[1,2,3].every(i=>p.item(20+i).title==='Junto A '+i&&p.item(30+i).title==='Junto B '+i)));

    // remover, favorito, capa, juntar
    A.c.mudar([{k:'x:t::8',v:{em:1}},{k:'f:catalog:t::9',v:{title:'Jogo Teste 9'}},{k:'k:t::9',v:{capa:await A.c.guardarCapa(JPG)}}]);
    A.c.rascunho({'item-1':{nome:'Linha Teste',grupo:'g1',grupoNome:'Card Junto',link:MAG,loja:'pkg',tipo:'jogo'}});
    await A.aplica();A.grava(A.itens().filter(x=>x.id!=='t::8'));await A.sinc();
    await B.sinc();const ini=B.c.inicio();
    ok('remoção, favorito, capa escolhida e card juntado chegam ao outro PC',!B.item(8)&&'t::8' in ini.removidos&&ini.favoritos['catalog:t::9']&&ini.linhas['item-1'].grupo==='g1'&&(await B.c.capa(ini.capas['t::9'])).equals(JPG),ini);
    B.grava([...B.itens(),card(8)]);await B.sinc();
    ok('a fonte trouxe de novo o removido: continua removido','t::8' in B.c.inicio().removidos&&!(await (async()=>{await A.sinc();return A.item(8)})()));
    B.grava(B.itens().filter(x=>x.id!=='t::8'));     // a tela filtra os removidos ao sincronizar a fonte

    // lista some de um PC
    A.grava([]);await A.sinc();await B.sinc();
    ok('lista vazia num PC não apaga nada na conta nem no outro',B.itens().length===12500&&B.c.estado().cards>=12500,B.itens().length);
    A=pc('pc-c',ana);await A.sinc();
    ok('PC novo recebe tudo',A.itens().length===12500&&!A.item(8),A.itens().length);
    // remoção grande: pergunta antes
    // como a tela faz: primeiro grava a lista sem os cards, depois diz que eles saíram
    const tira=()=>{const saem=A.itens().slice(0,5000);A.grava(A.itens().slice(5000));A.c.mudar(saem.map(x=>({k:'c:'+x.id,v:null,m:'fonte'})))};
    tira();r=await A.c.sincronizar();
    ok('remover muitos de uma vez: para e pergunta',r.parado==='pergunta'&&A.c.estado().pergunta.tipo==='enviar'&&A.c.estado().pergunta.total===5000,A.c.estado().pergunta);
    await A.c.responder('manter');await A.sinc();await B.sinc();
    ok('"manter" desfaz a remoção',A.itens().length>=12500&&B.itens().length>=12500,[A.itens().length,B.itens().length]);
    tira();await A.c.sincronizar();await A.c.responder('aceitar');await A.c.sincronizar();
    r=await B.c.sincronizar();
    ok('o outro PC também pergunta antes de perder muitos',r.parado==='pergunta'&&B.c.estado().pergunta.tipo==='receber',r);
    const antesB=B.itens().length;await B.c.responder('manter');await B.sinc();await A.sinc();
    ok('"manter" no outro PC devolve a lista à conta',B.itens().length===antesB&&A.itens().length===antesB,[A.itens().length,B.itens().length,antesB]);

    // servidor reinicia e perde o volume
    await n.ligar();A.edita(50,{title:'Depois do reinício'});await A.sinc();await B.sinc();
    ok('servidor reiniciado: continua de onde parou',B.item(50).title==='Depois do reinício');
    fs.rmSync(path.join(n.dir,'catalogo','contas'),{recursive:true});await n.ligar();await B.sinc();
    const Z=pc('pc-z',ana);await Z.sinc();
    ok('servidor perdeu os dados: o PC devolve a lista à conta',Z.itens().length===antesB&&B.itens().length===antesB,Z.itens().length);

    // outra conta no mesmo PC
    let X=B.entrar(bia);r=await X.c.sincronizar();
    ok('outra conta no mesmo PC: nada é enviado sem perguntar',r.parado==='pergunta'&&(await n.pede('GET','/conta/catalogo',{token:bia})).versao===0,r);
    await X.c.responder('trocar');await X.sinc();
    ok('"usar a lista da outra conta": começa vazia e a antiga fica guardada',X.itens().length===0&&fs.readdirSync(path.join(X.dir,'acervo')).some(f=>/^conta-/.test(f))&&(await n.pede('GET','/conta/catalogo',{token:bia})).versao===0,X.itens().length);
    X=X.entrar(ana);await X.c.sincronizar();await X.c.responder('trocar');await X.sinc();
    ok('voltar para a primeira conta traz a lista dela',X.itens().length===antesB,X.itens().length);

    // minhas contas: bia recebe a lista de ana
    const pb=(m,r,token,body)=>n.pede(m,r,{token,body});
    let M=pc('pc-bia',bia);M.grava([card(70001,{title:'Só da Bia'})]);await M.sinc();
    const codigo=(await pb('POST','/conta/contas/codigo',ana)).codigo;
    r=await M.c.pedido('contas-ligar',{codigo});ok('ligada: pede a troca de lista',r.estado.pergunta?.tipo==='ligacao',r);
    M.grava([...M.itens(),card(70002,{title:'Mudança que ainda não foi enviada'})]);await M.c.responder('trocar');await M.sinc();
    ok('a conta ligada mostra a lista da principal, sem a dela no meio',M.itens().length===X.itens().length&&!M.itens().some(i=>/Bia/.test(i.title)),M.itens().length);
    ok('mudar, remover e escolher capa são recusados aqui mesmo',M.c.mudar([{k:'c:t::1',v:null},{k:'x:t::1',v:{nome:'a'}}])===0&&/só recebe/.test(await M.c.pedido('capa',{dados:JPG}).catch(x=>x.message)));
    M.c.mudar([{k:'f:catalog:t::5',v:{title:'Favorito da Bia'}}]);M.grava(M.itens().slice(0,10));await M.sinc();
    ok('lista mexida no PC que só recebe não chega à principal',(await pb('GET','/conta/catalogo',ana)).registros['c:t::50'].v!==null&&!(await pb('GET','/conta/catalogo',ana)).registros['f:catalog:t::5']);
    await M.sinc();M=M.reabrir();
    // tira 4000 de uma vez na principal: quem só recebe acompanha sem perguntar
    X.c.mudar(X.itens().slice(0,4000).map(i=>({k:'x:'+i.id,v:{nome:i.title}})));X.c.estado();await X.c.sincronizar();await X.c.responder('aceitar');await X.sinc();
    r=await M.sinc();ok('mudança grande da principal chega sem pergunta',!r.parado&&M.c.pegar().length===0&&M.c.estado().removidos>=4000,[r,M.c.estado().removidos]);
    // desliga com a troca cortada no meio (a energia caiu depois de mover a pasta)
    await pb('POST','/conta/contas/desligar',bia);await M.c.sincronizar();
    const trazer=M.ac.trazer;M.ac.trazer=()=>{throw new Error('queda')};try{await M.c.responder('trocar')}catch{}M.ac.trazer=trazer;
    M=M.reabrir();M.c.inicio();
    ok('desligou (mesmo com a troca cortada no meio): volta a lista própria, com o que ainda não tinha sido enviado',M.itens().map(i=>i.id).sort().join()==='t::70001,t::70002',M.itens().length);
    await M.sinc();r=await pb('GET','/conta/catalogo',bia);
    ok('a fila e os favoritos dela vão para a conta dela',r.registros['c:t::70002']&&r.registros['f:catalog:t::5']&&!r.registros['c:t::50'],Object.keys(r.registros).length);
    ok('no disco não sobra a lista da outra conta',!fs.readFileSync(path.join(M.dir,'acervo','lista.anterior.json'),'utf8').includes('t::50"')&&!fs.readFileSync(path.join(M.dir,'acervo','conta','base.json'),'utf8').includes('t::50"'));

    // gravação
    const ac=createAcervo({pasta:()=>path.join(tmp,'grava')});
    ac.gravar(JSON.stringify({itens:[card(1)]}));ac.gravar(JSON.stringify({itens:[card(1),card(2)]}));
    fs.writeFileSync(path.join(tmp,'grava','lista.json'),'{"itens":[');
    const lido=createAcervo({pasta:()=>path.join(tmp,'grava')}).ler();
    ok('arquivo estragado: abre a cópia anterior e avisa',JSON.parse(lido.texto).itens.length===1&&/cópia anterior/.test(lido.aviso),lido);
    let e='';try{ac.gravar('{"itens":')}catch(x){e=x.message}ok('lista pela metade nunca é gravada',/incompleta/.test(e));
    const fim=fs.statSync(path.join(A.dir,'acervo','lista.json')).size;ok('lista maior que o limite antigo do navegador cabe (medido: '+fim+' bytes)',JSON.parse(fs.readFileSync(path.join(A.dir,'acervo','lista.json'))).itens.length===A.itens().length);
  }catch(e){falhas++;console.error(e)}
  finally{await n.fim();fs.rmSync(tmp,{recursive:true,force:true})}
  console.log(falhas?falhas+' falha(s)':'CONTA-CATALOGO OK');process.exit(falhas?1:0);
})();
