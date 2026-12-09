// "Minha lista" (Configurações): aplica aqui o que os outros aparelhos mudaram, envia a lista, mostra o que cada aparelho já
// recebeu e o que não vai para o PS4/Bartop. Um bloco só, montado por este arquivo; o visual fica em conta-catalogo.css.
// O trabalho de juntar e enviar é do conta-catalogo.js (processo principal). Teste: test/test-minha-lista.js.
(function(){
  const A=window.lumeAdminCatalogo,L=window.lumeAcervo,D=window.desktop;
  // Classificação "loja|tipo|console" que o servidor usa nas listas do PS4 e do Bartop. REGRA sobe quando o resultado muda.
  const REGRA=1,TIPO={game:'jogo',rom:'jogo',dlc:'dlc',update:'atualizacao',demo:'demo',homebrew:'homebrew',emulator:'emulador',app:'app',theme:'tema'};
  window.lumeClassificar=item=>{
    if(item.sourceId===A.ORIGEM)return;
    const info=platformOf(item)||{},kind=info.kind||'game',p=(info.platforms||[])[0]||'';
    item._p=[kind==='rom'?'roms':window.lumeCompactados?.ehCompactado(item)?'compactados':'pkg',TIPO[kind]||'jogo',p==='unknown'||p==='multi'?'':A.consoleDe(p)].join('|');item._r=REGRA;
  };
  if(!L||!D?.contaCatalogo)return;
  const pedir=(acao,args)=>D.contaCatalogo(acao,args);
  const limpa=e=>String(e&&e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const num=n=>Number(n||0).toLocaleString('pt-BR'),um=(n,s,p)=>num(n)+' '+(n===1?s:p);
  const quando=t=>t?new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
  const cria=(tag,cls,texto)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(texto!==undefined)n.textContent=texto;return n};
  const dobra=t=>{const s=cria('summary','focusable',t);s.dataset.esquerda='';return s};
  const botao=(texto,fn,cls='ghost-button')=>{const b=cria('button',cls+' focusable',texto);b.type='button';b.onclick=fn;return b};

  // ---------------------------------------------------------------- mudanças que chegaram dos outros aparelhos
  async function usar(mudancas){
    const cards=new Map(state.items.map(i=>[i.id,i])),c=L.conta,favoritos=[],voltaram=[];let geral=false;
    for(const {k,v} of mudancas){
      const tipo=k[0],id=k.slice(2);
      if(tipo==='x'){if(v){c.removidos.set(id,v);cards.delete(id)}else{c.removidos.delete(id);if(id.startsWith(A.ORIGEM+'::'))geral=true;else voltaram.push(id)}}
      else if(tipo==='k'){if(v)c.capas.set(id,v.capa);else c.capas.delete(id)}
      else if(tipo==='l'){if(v)c.linhas[id]=v;else delete c.linhas[id];geral=true}
      else if(tipo==='f')favoritos.push([id,v]);
      else if(tipo==='s'){if(v)sources.set(id,{...sources.get(id),...v,id});else sources.delete(id)}
      else if(tipo==='c'){if(v)cards.set(id,{addedAt:cards.get(id)?.addedAt||Date.now(),...v,id});else cards.delete(id)}
    }
    if(voltaram.length)for(const [id,v] of Object.entries(await pedir('valores',{ids:voltaram})||{}))if(!cards.has(id))cards.set(id,{addedAt:Date.now(),...v,id});
    state.items=L.arrumar([...cards.values()]);
    if(geral)await window.lumeCatalogoOficial?.refazer?.();
    if(favoritos.length)window.lumeFavorites?.receber(favoritos);
    L.mudou();const ok=await L.gravar();
    if(geral)window.lumeAdminUi?.atualizar?.();
    render();renderSources();
    return ok;
  }
  let aplicando=null,denovo=false;
  function receber(){
    if(aplicando){denovo=true;return aplicando}
    aplicando=(async()=>{do{
      denovo=false;const m=await pedir('pegar');if(!m?.length)break;
      if(!await usar(m))break;                               // não gravou: continua na espera e é aplicado na próxima vez
      await pedir('aplicado',{chaves:m.map(x=>x.k)});
      showToast('Lista nova recebida: '+um(m.length,'mudança','mudanças')+'.');
    }while(denovo)})().catch(()=>{}).finally(()=>{aplicando=null;pintar()});
    return aplicando;
  }
  D.onContaCatalogoAplicar?.(()=>receber());

  // ---------------------------------------------------------------- bloco em Configurações
  let caixa=null,estado={},conta={},avisoEnvio='';
  const parte=nome=>caixa.querySelector('[data-p="'+nome+'"]');
  function montar(){
    if(caixa)return;
    const alvo=document.getElementById('catalogoAparelhos');if(!alvo)return;
    caixa=cria('section','minha-lista');caixa.id='minhaLista';
    caixa.innerHTML='<h3>Minha lista</h3><p class="item-count" data-p="conta"></p><p class="item-count" data-p="estado" role="status"></p>'
      +'<div class="dialog-button-row" data-p="acoes"></div><ul class="minha-lista-aparelhos" data-p="aparelhos"></ul><p class="item-count" data-p="dica" hidden>Falta um aparelho aqui? Ele deve estar em outra conta. No aparelho, veja Ajustes › Conta. Se a conta também é sua, ligue as duas em "Minhas contas".</p>';
    montarContas();
    parte('acoes').append(botao('Enviar para meus aparelhos',enviar,'primary-button'));
    for(const [titulo,fn] of [['O que não vai para o PS4 e o Bartop',resumo],['Removidos da minha lista',removidos],['Mudanças substituídas por outra mais nova',substituidas],['Cópias anteriores da lista',copias],['Capas nesta abertura',capas]]){
      const d=cria('details','minha-lista-mais'),corpo=cria('div');d.append(dobra(titulo),corpo);caixa.append(d);
      d.addEventListener('toggle',async()=>{if(!d.open)return;corpo.textContent='Lendo…';try{const nos=await fn(()=>{d.open=false;d.open=true});corpo.replaceChildren(...nos)}catch(e){corpo.textContent=limpa(e)}});
    }
    alvo.prepend(caixa);
  }
  const PERGUNTAS={
    receber:p=>['Outro aparelho desta conta tirou '+um(p.total,'item','itens')+' de '+num(p.de)+'. Tirar daqui também?',[['Tirar daqui também','aceitar'],['Manter a lista deste PC','manter']]],
    enviar:p=>['Este PC tirou '+um(p.total,'item','itens')+' de '+num(p.de)+' da sua lista. Tirar dos outros aparelhos também?',[['Tirar de todos','aceitar'],['Trazer os itens de volta','manter']]],
    'outra-conta':p=>['Este PC tem a lista de outra conta ('+um(p.total,'item','itens')+'). O que fazer com a conta que entrou agora?',[['Usar só a lista desta conta','trocar'],['Juntar as duas listas','juntar']]]
  };
  function perguntar(onde,p){
    const [texto,opcoes]=(PERGUNTAS[p.tipo]||(()=>['',[]]))(p),b=cria('div','minha-lista-pergunta');b.setAttribute('role','alert');b.append(cria('p','',texto));
    for(const [rotulo,escolha] of opcoes)b.append(botao(rotulo,async()=>{
      if(p.tipo==='outra-conta'){await L.gravar();if(escolha==='trocar')L.parar()}
      try{estado=await pedir('responder',{escolha})||estado}catch(e){showToast(limpa(e));return}
      if(escolha==='trocar'){location.reload();return}                       // a lista da outra conta fica guardada e volta se ela entrar de novo
      receber();pintar();
    }));
    onde.replaceChildren(b);
  }
  // a conta foi ligada ou desligada: guarda a lista de agora e abre a outra, sem perguntar de novo
  let trocando=false;
  async function trocarLista(p){
    if(trocando)return;trocando=true;
    if(!await L.gravar()){trocando=false;return}                            // sem guardar a de agora, não troca
    L.parar();
    try{await pedir('responder',{escolha:'trocar'});sessionStorage.setItem('lume-troca',p.principal?'Este PC agora mostra a lista da conta '+p.principal+'.':'A lista desta conta voltou.')}catch(e){showToast(limpa(e))}
    location.reload();
  }
  // ---------------------------------------------------------------- minhas contas
  // Uma pessoa, várias contas: a principal cria um código e a outra digita. Nenhuma vê mais nada da outra.
  let contasCaixa=null;
  function montarContas(){
    contasCaixa=cria('details','minha-lista-mais minhas-contas');contasCaixa.append(dobra('Minhas contas'),cria('div'));
    contasCaixa.addEventListener('toggle',()=>{if(contasCaixa.open)pintarContas()});caixa.append(contasCaixa);
  }
  async function pintarContas(aviso=''){
    const corpo=contasCaixa.lastChild,msg=cria('p','item-count',aviso);msg.setAttribute('role','status');
    let c;try{c=await pedir('contas')}catch(e){corpo.replaceChildren(cria('p','item-count',limpa(e)));return}
    const fazer=async(acao,args,pronto)=>{msg.textContent='Um momento…';try{const r=await pedir(acao,args);estado=r?.estado||estado;await pintarContas(pronto);pintar();aparelhos().catch(()=>{})}catch(e){msg.textContent=limpa(e)}};
    if(c.principal){
      corpo.replaceChildren(cria('p','','Esta conta recebe a lista da conta '+c.principal.conta+'. Só ela muda a lista. A lista que esta conta tinha está guardada.'),
        botao('Desligar e voltar à minha lista',async()=>{if(await window.lumeDialogo.confirmar('Desligar esta conta da conta '+c.principal.conta+'?\nA lista dela some dos aparelhos desta conta e volta a lista que esta conta tinha. Jogos baixados, saves e ROMs continuam.',{ok:'Desligar'}))fazer('contas-desligar',{},'Desligada.')}),msg);return;
    }
    const nos=[cria('p','item-count','Tem mais de uma conta Lume? Todas podem receber a lista desta. Saves, favoritos, perfil e mensagens continuam separados.')];
    if(c.recebem.length){
      const u=cria('ul');for(const r of c.recebem){const li=cria('li','',r.conta+' ');li.append(botao('Desligar',async()=>{if(await window.lumeDialogo.confirmar('Desligar a conta '+r.conta+'?\nEla deixa de receber esta lista. Jogos baixados, saves e ROMs dela continuam.',{ok:'Desligar'}))fazer('contas-desligar',{id:r.id},'Desligada.')}));u.append(li)}
      nos.push(cria('p','','Recebem esta lista:'),u);
    }
    const codigo=cria('p','minhas-contas-codigo');
    nos.push(cria('p','','Esta é a conta principal, onde eu mudo a lista:'),botao('Criar código',async()=>{try{const r=await pedir('contas-codigo');codigo.textContent=r.codigo;msg.textContent='Entre na outra conta no Lume do computador, abra Ajustes › Catálogo e capas › Minhas contas e digite este código. Vale uma vez, até '+quando(r.vence)+'.'}catch(e){msg.textContent=limpa(e)}}),codigo);
    if(!c.recebem.length){
      const campo=cria('input','focusable');campo.maxLength=12;campo.autocomplete='off';campo.placeholder='XXXX-XXXX';campo.setAttribute('aria-label','Código da conta principal');
      nos.push(cria('p','','Esta conta vai receber a lista de outra:'),campo,botao('Usar código',()=>{if(!campo.value.trim()){msg.textContent='Digite o código que a conta principal mostrou.';return}fazer('contas-ligar',{codigo:campo.value},'Ligada.')}));
    }
    corpo.replaceChildren(...nos,msg);
  }
  function pintar(){
    const p=estado.pergunta;if(p?.tipo==='ligacao'&&conta.connected){trocarLista(p);return}let faixa=document.getElementById('minhaListaFaixa');
    if(p&&conta.connected){if(!faixa){faixa=cria('div','minha-lista-faixa');faixa.id='minhaListaFaixa';document.body.append(faixa)}if(faixa.dataset.t!==p.tipo+p.total){faixa.dataset.t=p.tipo+p.total;perguntar(faixa,p)}}else faixa?.remove();
    if(!caixa)return;
    parte('conta').textContent=conta.connected?'Conta neste PC: '+conta.email+(L.principal?'. A lista é da conta '+L.principal+': só ela muda.':''):'Entre na sua conta Lume para a lista chegar sozinha aos seus aparelhos.';
    parte('acoes').hidden=!conta.connected||Boolean(L.principal);contasCaixa.hidden=!conta.connected;
    parte('acoes').firstChild.disabled=Boolean(estado.enviando);
    const total=state.items.length;
    parte('estado').textContent=!conta.connected?um(total,'item guardado','itens guardados')+' só neste PC.':estado.passo||avisoEnvio||estado.erro
      ||(p?'Esperando a sua resposta.':estado.pendentes?um(estado.pendentes,'mudança espera','mudanças esperam')+' para ir para a conta. Vai sozinho.':estado.versao?'Tudo guardado na conta'+(estado.em?' (conferido em '+quando(estado.em)+')':'')+'.':'');
    if(!conta.connected){parte('aparelhos').replaceChildren();parte('dica').hidden=true}
  }
  async function aparelhos(){
    if(!caixa||!conta.connected)return [];
    const r=await pedir('aparelhos'),contas=r?.contas||[],lista=[...(r?.aparelhos||[]),...contas.flatMap(c=>c.aparelhos)];
    const titulo=t=>cria('li','minha-lista-conta',t);
    parte('aparelhos').replaceChildren(...(contas.length?[titulo('Conta '+conta.email)]:[]),...(r?.aparelhos||[]).map(linha),...contas.flatMap(c=>[titulo('Conta '+c.conta),...c.aparelhos.map(linha),...(c.aparelhos.length?[]:[cria('li','espera','Nenhum aparelho entrou nesta conta ainda.')])]));
    parte('dica').hidden=false;
    return lista;
    function linha(a){
      const li=cria('li',a.emDia?'em-dia':'espera'),eu=a.id==='pc:'+estado.aparelho;
      li.append(cria('b','',a.nome+(eu?' (este PC)':'')),cria('span','',a.emDia?'Em dia':'Recebe quando ligar'+(a.recebeu||a.tipo==='pc'?'':' (com o Lume atualizado)')),
        cria('small','',[a.visto?'Visto em '+quando(a.visto):'',a.recebeu?'recebeu a versão '+a.recebeu.versao+(a.recebeu.em?' em '+quando(a.recebeu.em):''):'ainda não recebeu',a.recebeu?um(a.recebeu.itens,'item','itens'):''].filter(Boolean).join(' · ')));
      if(a.recebeu?.pulados?.length)li.append(cria('small','','Não mostrou: '+a.recebeu.pulados.map(x=>num(x.total)+' '+x.motivo).join(' · ')));
      return li;
    }
  }
  async function enviar(){
    avisoEnvio='';estado.enviando=true;estado.passo='Gravando a lista…';pintar();
    try{
      if(!await L.gravar())throw new Error('A lista não foi gravada neste PC: '+L.erro+'. Nada foi enviado.');
      const r=await pedir('enviar');estado=r?.estado||estado;
      if(r?.erro)throw new Error(r.erro);
      if(r?.parado==='pergunta'){pintar();return}
      await receber();
      const lista=await aparelhos(),outros=lista.filter(a=>a.id!=='pc:'+estado.aparelho),dia=outros.filter(a=>a.emDia).length;
      estado=await pedir('estado')||estado;
      avisoEnvio='Lista guardada na conta (versão '+estado.versao+'). '+(!outros.length?'Nenhum outro aparelho entrou nesta conta ainda.':dia===outros.length?'Todos os aparelhos estão em dia.'
        :um(outros.length-dia,'aparelho ainda vai buscar','aparelhos ainda vão buscar')+': cada um recebe sozinho quando abrir o Lume com internet. Este PC pode ser desligado.');
    }catch(e){avisoEnvio=limpa(e)}
    estado.enviando=false;estado.passo='';pintar();
  }
  // ---------------------------------------------------------------- partes que abrem
  async function resumo(){
    const r=await pedir('resumo'),nos=[];
    for(const [nome,x] of [['PS4',r.ps4],['Bartop',r.bartop]]){
      nos.push(cria('p','item-count',nome+': '+um(x.enviados,'item vai','itens vão')+(x.motivos.length?'':'. Nada fica de fora')+'.'));
      for(const m of x.motivos){const d=cria('details'),u=cria('ul');d.append(dobra(m.texto+': '+num(m.total)),u);u.append(...m.exemplos.map(n=>cria('li','',n)));if(m.total>m.exemplos.length)u.append(cria('li','','e mais '+num(m.total-m.exemplos.length)));nos.push(d)}
    }
    if(r.semCapa)nos.push(cria('p','item-count',um(r.semCapa,'item vai','itens vão')+' sem a capa, que está num formato que o PS4 não abre (WebP). Escolha outra capa para esses.'));
    return nos;
  }
  async function trazer(ids,abrir){
    const lista=ids.map(id=>({k:'x:'+id,v:null}));await L.mudar(lista);await usar(lista);abrir();
  }
  async function removidos(abrir){
    const r=[...L.conta.removidos];if(!r.length)return [cria('p','item-count','Nenhum item removido.')];
    const u=cria('ul');for(const [id,v] of r.slice(0,200)){const li=cria('li','',(v.nome||'Item sem nome')+' ');li.append(botao('Mostrar de novo',()=>trazer([id],abrir)));u.append(li)}
    return [u,botao('Mostrar todos de novo ('+num(r.length)+')',()=>trazer(r.map(x=>x[0]),abrir))];
  }
  async function substituidas(abrir){
    const l=(await pedir('substituidas'))?.substituidas||[];if(!l.length)return [cria('p','item-count','Nenhuma. Quando dois aparelhos mudam o mesmo item, vale a mudança mais nova e a outra aparece aqui.')];
    const u=cria('ul');for(const s of l.slice(0,100)){const li=cria('li','',(s.v?.title||s.v?.nome||(s.v?'Mudança':'Remoção')+' de um item')+' · '+quando(s.em)+' ');li.append(botao('Usar esta',async()=>{await L.mudar([{k:s.k,v:s.v}]);await usar([{k:s.k,v:s.v}]);showToast('Pronto. Vale em todos os aparelhos.');abrir()}));u.append(li)}
    return [u];
  }
  async function copias(){
    const l=(await pedir('copias'))?.copias||[];if(!l.length)return [cria('p','item-count','Ainda não há cópias.')];
    const u=cria('ul');for(const c of l){const li=cria('li','','Versão '+c.versao+' · '+um(c.total,'item próprio','itens próprios')+' · '+quando(c.em)+' ');
      li.append(botao('Voltar para esta',async()=>{if(!await window.lumeDialogo.confirmar('Voltar a lista de todos os seus aparelhos para a versão '+c.versao+'?\nA lista de agora também fica guardada aqui.',{ok:'Voltar'}))return;try{await L.gravar();const r=await pedir('voltar',{versao:c.versao});estado=r?.estado||estado;await receber();showToast('A lista voltou.')}catch(e){showToast(limpa(e))}}));u.append(li)}
    return [u];
  }
  async function capas(){
    const n=await D.capasDiagnostico()||{},falhas=Object.entries(n).filter(([k])=>k.startsWith('falha'));
    const linha=(t,v)=>cria('li','',t+': '+num(v)),u=cria('ul');
    u.append(linha('Do pacote do Lume',(n.pacote||0)+(window.lumeLoja?.doPacote||0)),linha('Já guardadas neste PC',n.disco),linha('Escolhidas por você',n.conta),linha('Baixadas agora',n.baixada),linha('Esperando para tentar de novo',n.espera),...falhas.map(([k,v])=>linha(k[0].toUpperCase()+k.slice(1),v)));
    return [u];
  }

  // ---------------------------------------------------------------- partida
  async function atualizar(){try{estado=await pedir('estado')||{}}catch{}pintar()}
  let antes='';
  D.onContaCatalogo?.(e=>{estado=e||estado;pintar();const v=estado.versao+'/'+estado.pendentes;if(v!==antes&&!estado.enviando){antes=v;if(caixa?.getClientRects().length)aparelhos().catch(()=>{})}});
  const daConta=s=>{const mudou=s?.connected!==conta.connected||s?.email!==conta.email;conta=s||{};if(mudou){avisoEnvio='';atualizar()}};
  D.onCloudStatus?.(daConta);
  montar();
  const troca=sessionStorage.getItem('lume-troca');if(troca){sessionStorage.removeItem('lume-troca');showToast(troca)}
  if(L.aviso)showToast(L.aviso);
  (async()=>{try{daConta(await D.cloudStatus())}catch{}await atualizar();if(estado.aplicar)receber()})();
  // Lume aberto o dia todo: confere o catálogo geral de vez em quando (sem mudança, o servidor só responde "igual")
  setInterval(async()=>{const v=L.oficial.versao;if(v>0&&await window.lumeCatalogoOficial.carregar().catch(()=>false)&&L.oficial.versao!==v)render()},30*60e3);
  window.lumeNav?.onChange?.(v=>{if(v==='configuracoes')atualizar().then(aparelhos).catch(()=>{})});
  window.lumeMinhaLista={enviar,receber,usar,aparelhos,get estado(){return estado},get aviso(){return avisoEnvio}};
})();
