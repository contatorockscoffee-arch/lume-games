// Anda por todas as telas e janelas só com o controle: a partir do primeiro item, as quatro direções têm que chegar a todos os
// botões e campos visíveis, e Bola tem que fechar ou voltar. Usa a mesma função que o controle de verdade chama.
// Uso: node test/tela/andar.js      TELA=loja,ftp   TAM=1440x900
const {cria}=require('./servidor'),{abre,dorme}=require('./navegador'),{TELAS,FECHA}=require('./telas');
const quais=process.env.TELA?.split(','),[W,H]=(process.env.TAM||'1440x900').split('x').map(Number);
const ANDA=`(async()=>{
  const nome=e=>(e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+String(e.className).split(' ').slice(0,2).join('.'))+' "'+(e.getAttribute('aria-label')||e.textContent||e.placeholder||'').trim().replace(/\\s+/g,' ').slice(0,26)+'"';
  const raiz=document.querySelector('#osk:not([hidden])')||[...document.querySelectorAll('dialog[open]')].pop()||(window.lumeSala?.aberta?document.querySelector('#salaPage'):document.body);
  // abas ficam com L1/R1, letras com L2/R2, estrela e seleção da capa com Triângulo; capas repetidas contam pela primeira e pela última da tela
  const fora='[data-fundo],.nav,.brand,#letterRail,.favorite-toggle,.queue-select,.bp-hints,[inert],[aria-hidden=true],.ftp-row,.ftp-table [data-sort],#toast';
  const alvos=()=>{const t=[...raiz.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex="0"]')].filter(e=>!e.disabled&&e.type!=='hidden'&&e.checkVisibility({visibilityProperty:true})&&!e.closest(fora)&&(raiz!==document.body||!e.closest('dialog,#osk')));return t.filter(e=>!e.matches('.media-card')).concat(t.filter(e=>e.matches('.media-card')).slice(0,14))};
  const quadro=()=>new Promise(r=>requestAnimationFrame(r));
  if(raiz===document.body)scrollTo(0,0);await quadro();
  document.activeElement?.blur();lumePad._action('down');await quadro();
  const vistos=new Set(),fila=[document.activeElement];let passos=0;
  while(fila.length&&passos<2600){
    const e=fila.shift();if(!e||e===document.body||vistos.has(e)||!e.isConnected)continue;vistos.add(e);
    if(e.matches('.media-card')&&[...vistos].filter(x=>x.matches('.media-card')).length>90)continue;
    for(const d of ['up','down','left','right']){
      if(!e.isConnected)break;
      // barra e linha com valor mudam de valor para os lados; a estante anda: aqui só interessa sair delas
      if((d==='left'||d==='right')&&(e.type==='range'||e.dataset.passo!==undefined||e.matches('.estante')))continue;
      lumePad.focusEl(e);lumeRolagem.para?.();if(document.activeElement!==e)break;
      if(e.matches('.ftp-table'))for(let i=0;i<40&&document.activeElement===e;i++)lumePad.move(d);else lumePad.move(d);
      passos++;if(passos%60===0)await quadro();
      const n=document.activeElement;if(n&&n!==e&&!vistos.has(n))fila.push(n);
    }
  }
  // lista redesenhada no meio do passeio: vale o item igual que foi visitado antes
  const chave=e=>nome(e)+JSON.stringify({...e.dataset}),iguais=new Set([...vistos].filter(e=>!e.isConnected).map(chave));
  return {total:alvos().length,chegou:vistos.size,passos,faltam:alvos().filter(e=>!vistos.has(e)&&!iguais.has(chave(e))).map(nome)};
})()`;
(async()=>{
  const s=await cria(),n=await abre(),p=await n.pagina();let ruins=0,telas=0,total=0;
  try{
    await p.tamanho(W,H);await p.chama('Page.navigate',{url:s.url+'/index.html?cenario=dono'});await p.ate("document.readyState==='complete'&&window.lumeAdminUi&&!document.body.classList.contains('gate-on')",15000);await p.js("lumeAbertura.pular();lumeFundo.liga(false);lumeSom.muda({mudo:true},false);0");await dorme(600);
    for(const [nome,abrir] of TELAS){
      if(quais&&!quais.includes(nome)||/^(aviso|loja-fim|ajustes-emuladores-fim|comunidade-emojis|admin-menu)/.test(nome))continue;
      try{
        await p.js(FECHA);await p.js(abrir);await dorme(450);
        const r=await p.js(ANDA);telas++;total+=r.total;if(r.faltam.length){ruins++;console.log('RUIM ',nome,r.chegou+'/'+r.total,r.faltam.slice(0,14).join(' ; '))}
        // Bola: fecha a janela, ou volta um passo nas telas que têm de onde voltar
        const antes=await p.js("[document.querySelectorAll('dialog[open]').length,lumePad.keyboardOpen,lumeNav.current,lumeAjustes.aberto,lumeRetroUi.emuConsole||'',Boolean(lumeCommunity.chatWith),Boolean(document.querySelector('.tv-barra.controles'))].join()");await p.js("if(document.activeElement?.closest('.top-actions'))lumePad.firstIn(document.body)?.focus();lumePad._action('b')");await dorme(300);
        const depois=await p.js("[document.querySelectorAll('dialog[open]').length,lumePad.keyboardOpen,lumeNav.current,lumeAjustes.aberto,lumeRetroUi.emuConsole||'',Boolean(lumeCommunity.chatWith),Boolean(document.querySelector('.tv-barra.controles'))].join()");
        const temVolta=/^(\d*[1-9]),|,true,/.test(antes)||/^(ftp|conectar|ajustes-|emuladores|comunidade-privado|favoritos)/.test(nome);if(temVolta&&antes===depois){ruins++;console.log('RUIM ',nome,'Bola não voltou:',antes)}
      }catch(e){ruins++;console.log('ERRO ',nome,e.message.split('\n')[0])}
    }
    for(const e of new Set(p.erros)){ruins++;console.log('ERRO na página',String(e).slice(0,250))}
  }finally{await n.fecha();await s.fecha()}
  console.log(telas+' telas, '+total+' controles, '+ruins+' problemas');process.exit(ruins?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
