// A lista deste PC, do lado da tela. Carregado antes do app.js. Cards, fontes e a versão do catálogo geral são gravados juntos num
// arquivo (acervo.js): a versão nunca fica marcada sem os cards dela. Também guarda o que a conta já respondeu: cards que a
// pessoa removeu, capas escolhidas e o rascunho do catálogo geral. Regras: docs/catalogo.md. Teste: test/test-acervo-tela.js.
(function(){
  const D=window.desktop||{};
  const limpa=e=>String(e&&e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  // ---------------------------------------------------------------- abertura e migração
  // Até a 2.9.14 a lista ficava no armazenamento do navegador (limite de ~5 milhões de letras). Ela é copiada para o arquivo,
  // o arquivo é relido e conferido, e a cópia antiga continua onde estava, como reserva.
  const antiga=k=>{try{const v=JSON.parse(localStorage.getItem(k));return Array.isArray(v)?v:[]}catch{return []}};
  let lido={};try{lido=D.acervoLer?.()||{}}catch(e){lido={erro:limpa(e)}}
  let dados=null;try{dados=lido.texto?JSON.parse(lido.texto):null}catch{}
  const migrou=!dados;
  if(!dados)dados={itens:antiga('meu-acervo-items-v1'),fontes:antiga('meu-acervo-sources-v1'),oficial:{versao:Number(localStorage.getItem('lume-catalogo-oficial-versao'))||0,formato:''}};
  const conta={removidos:new Map(Object.entries(lido.conta?.removidos||{})),capas:new Map(Object.entries(lido.conta?.capas||{})),linhas:lido.conta?.linhas||{}};
  let oficial={versao:Number(dados.oficial?.versao)||0,formato:String(dados.oficial?.formato||'')};

  // ---------------------------------------------------------------- removidos e capas escolhidas
  // as fontes embutidas numeram os cards pela posição: lá o nome também precisa ser o mesmo
  const removido=item=>{const r=conta.removidos.get(item.id);return Boolean(r)&&(!/^lume-v2:/.test(item.id)||!r.nome||r.nome===item.title)};
  function despir(item){
    if(!item?.capaEscolhida)return item;
    const {capaEscolhida,coverCatalogo,...r}=item;return {...r,cover:coverCatalogo||''};
  }
  function vestir(item){
    const capa=conta.capas.get(item.id);
    if(!capa)return despir(item);
    return item.capaEscolhida&&item.cover===capa?item:{...despir(item),coverCatalogo:despir(item).cover||'',cover:capa,capaEscolhida:true};
  }
  const arrumar=itens=>itens.filter(i=>i&&i.id&&!removido(i)).map(vestir);
  // capa que não abriu: vale só nesta abertura (não é gravada; quem decide quando tentar de novo é o capas-falhas.js)
  const quebrou=item=>Object.defineProperty(item,'coverBroken',{value:true,writable:true,configurable:true,enumerable:false});

  // ---------------------------------------------------------------- gravar
  let sujo=false,timer=0,rodando=null,erro='',parado=false,tentativas=0;
  function texto(){
    // a classificação vai junto porque o servidor monta as listas do PS4 e do Bartop com ela
    if(window.lumeClassificar)for(const i of state.items)window.lumeClassificar(i);
    return JSON.stringify({formato:1,itens:state.items,fontes:typeof sources==='undefined'?dados.fontes:[...sources.values()],oficial});
  }
  function agendar(ms){if(!timer)timer=setTimeout(()=>{timer=0;gravar()},ms)}
  function mudou(){if(parado)return;sujo=true;agendar(1500)}
  // true = está no disco, conferido
  async function gravar(){
    if(parado||!D.acervoGravar)return !parado;
    while(rodando)await rodando;
    if(!sujo)return true;
    clearTimeout(timer);timer=0;sujo=false;
    rodando=(async()=>{try{await D.acervoGravar(texto());erro='';tentativas=0}catch(e){sujo=true;erro=limpa(e);tentativas++;agendar(Math.min(30,tentativas)*20000)}})();
    await rodando;rodando=null;avisar();
    return !erro;
  }
  function gravarJa(){
    if(!sujo||parado||!D.acervoGravarJa)return;
    const r=D.acervoGravarJa(texto());if(!r?.erro)sujo=false;
  }
  function avisar(){
    if(typeof document==='undefined'||!document.body)return;
    let n=document.getElementById('acervoErro');
    if(!erro){n?.remove();return}
    if(!n){
      n=document.createElement('div');n.id='acervoErro';n.className='acervo-erro';n.setAttribute('role','alert');
      const t=document.createElement('span'),b=document.createElement('button');b.type='button';b.className='ghost-button focusable';b.textContent='Tentar de novo';b.onclick=()=>gravar();
      n.append(t,b);document.body.append(n);
    }
    n.firstChild.textContent='A lista não foi gravada neste PC: '+erro+'. O que você mudou agora some se fechar o Lume. A última lista gravada continua inteira.';
  }

  // ---------------------------------------------------------------- mudanças que vão para a conta
  // conta ligada a uma principal ("Minhas contas"): a lista chega pronta e só a principal muda
  const principal=lido.conta?.principal||'',soRecebe='Esta conta só recebe a lista. Para mudar, entre na conta '+principal+'.';
  function podeMudar(){if(!principal)return true;if(typeof showToast==='function')showToast(soRecebe);return false}
  const mudar=lista=>lista.length&&D.contaCatalogo?D.contaCatalogo('mudar',{lista}).catch(()=>0):Promise.resolve(0);
  // Card que saiu por um motivo conhecido (a fonte não tem mais, o catálogo geral entrou no lugar). Primeiro grava a lista sem ele.
  async function retirar(ids,motivo){
    ids=ids.filter(id=>!String(id).startsWith('lume-oficial::'));
    if(ids.length&&await gravar())await mudar(ids.map(id=>({k:'c:'+id,v:null,m:motivo})));
  }
  // "Remover": some em todos os aparelhos da conta e não volta quando a fonte é lida de novo. O card continua guardado na conta.
  async function remover(itens){
    if(!podeMudar())return;
    const ids=new Set(itens.map(i=>i.id));
    for(const i of itens)conta.removidos.set(i.id,{nome:i.title||''});
    state.items=state.items.filter(i=>!ids.has(i.id));mudou();
    await mudar(itens.map(i=>({k:'x:'+i.id,v:{nome:i.title||''}})));
  }
  // capa: endereço https, /conta/capa/… ou '' (volta a do catálogo). Vale para todos os itens dados (as versões do mesmo card).
  async function porCapa(itens,capa){
    if(!podeMudar())return;
    const ids=new Set(itens.map(i=>i.id));
    for(const id of ids)if(capa)conta.capas.set(id,capa);else conta.capas.delete(id);
    state.items=state.items.map(i=>ids.has(i.id)?vestir(i):i);mudou();
    await mudar([...ids].map(id=>({k:'k:'+id,v:capa?{capa}:null})));
  }
  // origem: {url} | {dados} | {chave do banco do dono}. A imagem fica guardada na conta; se não der, um https continua valendo.
  async function escolherCapa(itens,origem){
    if(principal)throw new Error(soRecebe);
    let capa='';
    try{capa=await D.contaCatalogo('capa',origem)||''}catch(e){if(!/^https:\/\//i.test(origem.url||''))throw new Error(limpa(e))}
    if(!capa&&/^https:\/\//i.test(origem.url||''))capa=origem.url;
    if(capa)await porCapa(itens,capa);
    return capa;
  }

  window.lumeAcervo={
    itens:()=>arrumar((dados.itens||[]).map(i=>i?.coverBroken===undefined?i:(({coverBroken,...r})=>r)(i))),quebrou,fontes:()=>dados.fontes||[],get oficial(){return oficial},marcarOficial(versao,formato){oficial={versao:Number(versao)||0,formato:String(formato)};mudou()},
    principal,podeMudar,conta,removido,vestir,despir,arrumar,mudou,gravar,gravarJa,mudar,retirar,remover,porCapa,escolherCapa,
    parar(){parado=true;clearTimeout(timer)},aviso:lido.aviso||lido.erro||'',migrou,get erro(){return erro}
  };
  if(migrou)sujo=true;
  if(typeof window.addEventListener==='function'){
    window.addEventListener('beforeunload',gravarJa);window.addEventListener('pagehide',gravarJa);
    if(migrou)window.addEventListener('load',()=>gravar());
  }
})();
