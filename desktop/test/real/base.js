// Ajudantes dos testes no app de verdade: anotar o resultado, clicar, digitar, esperar, controle simulado.
const fs=require('fs'),path=require('path');
const {dorme}=require('./ambiente');
const J=JSON.stringify;
const BOT={a:0,b:1,x:2,y:3,l1:4,r1:5,l2:6,r2:7,share:8,start:9,l3:10,r3:11,up:12,down:13,left:14,right:15,home:16};
module.exports=function base({saida,so}){
  const t={p:null,A:null,resultado:[],medidas:{},saida,dorme,J};
  let grupo='',onde='';
  const anota=(nome,r,e,lugar)=>{t.resultado.push({grupo,nome,onde:lugar||onde,r,por:e?String(e.message||e).split('\n').slice(0,3).join(' ').slice(0,400):''});console.log((r==='passou'?'OK    ':r==='falhou'?'FALHA ':'FORA  ')+nome+(e?'  ->  '+String(e.message||e).slice(0,500):''))};
  const js=(...a)=>t.p.js(...a),ate=(...a)=>t.p.ate(...a),clica=s=>t.p.clica(s),tecla=(...a)=>t.p.tecla(...a);
  const limpa=()=>js("(async()=>{if(lumePad.keyboardOpen)lumePad.closeKeyboard();for(const d of document.querySelectorAll('dialog[open]'))d.close();if(lumeEmulacao.ativo)await lumeEmulacao.sair({perguntar:false});return true})()");
  Object.assign(t,{js,ate,clica,tecla,limpa,anota,
    async G(nome,lugar,f){if(so&&nome!=='2.1'&&!so.includes(nome))return;grupo=nome;onde=lugar;console.log('\n== '+nome+' '+lugar);try{await f()}catch(e){anota('(o grupo parou)','falhou',e)}},
    async T(nome,f,lugar){
      let relogio;
      try{await Promise.race([f(),new Promise((_,nao)=>{relogio=setTimeout(()=>nao(new Error('passou de 2,5 minutos')),150000)})]);anota(nome,'passou',null,lugar);return true}
      catch(e){anota(nome,'falhou',e,lugar);try{await t.p.foto(path.join(saida,'falhas',grupo+'-'+t.resultado.length+'.png'))}catch{}try{await t.A.ctl('/semcaixas');await limpa()}catch{}return false}finally{clearTimeout(relogio)}
    },
    fora:(nome,por,lugar)=>anota(nome,'não deu para testar aqui',por,lugar),
    vis:s=>`(()=>{const e=document.querySelector(${J(s)});return Boolean(e&&e.checkVisibility())})()`,
    texto:s=>js(`document.querySelector(${J(s)})?.textContent.trim()`),
    async escreve(sel,v){await clica(sel);await js(`(()=>{const e=document.querySelector(${J(sel)});e.focus();e.select?.()})()`);if(v)await t.p.digita(v);else await tecla('Backspace')},
    escolhe:(sel,v)=>js(`(()=>{const e=document.querySelector(${J(sel)});if(!e.checkVisibility())throw new Error('lista escondida');e.focus();e.value=${J(v)};if(e.value!==${J(v)})throw new Error('a lista não tem '+${J(v)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`),
    // janela de pergunta do Lume: clica no botão com esse nome
    async pergunta(rotulo){await ate("document.querySelector('dialog.pergunta[open]')?1:0",6000,'pergunta do Lume');await dorme(150);await clica(`(()=>[...document.querySelectorAll('dialog.pergunta[open] button')].find(b=>b.textContent.trim()===${J(rotulo)}))()`);await dorme(100)},
    async responde(v){await ate("document.querySelector('dialog.pergunta[open] input')?1:0",6000,'pergunta com campo');await js("(()=>{const i=document.querySelector('dialog.pergunta[open] input');i.focus();i.select()})()");await t.p.digita(v)},
    temPergunta:()=>js("Boolean(document.querySelector('dialog.pergunta[open]'))"),
    simSePerguntar:async()=>{await dorme(250);await js("document.querySelector('dialog.pergunta[open] .primary-button')?.click()")},
    async aba(v){await clica(`.topbar [data-view="${v}"]`);await ate(`lumeNav.current===${J(v)}`)},
    async tem(f,ms,nome){for(const fim=Date.now()+ms;Date.now()<fim;await dorme(100)){const v=await f();if(v)return v}throw new Error('Não aconteceu: '+(typeof nome==='function'?nome():nome))},
    async aberto(tipo,re){let vistos=[];return t.tem(async()=>{vistos.push(...await t.A.ctl('/abertos'));return vistos.some(([x,v])=>x===tipo&&re.test(String(v)))},5000,()=>'abrir '+tipo+' '+re+', veio '+J(vistos).slice(0,200))},
    igual:(f,b)=>fs.existsSync(f)&&fs.readFileSync(f).equals(b),
    async buscaLoja(v){if(await js("lumeNav.current!=='loja'"))await t.aba('loja');await js('scrollTo(0,0)');await t.escreve('#searchInput',v);await dorme(350)},
    async abreItem(v){await t.buscaLoja(v);await clica('#grid .media-card');await ate("document.querySelector('#detailsDialog').open")},
    linha:(n,ul='#downloadsAndamento')=>`[...document.querySelectorAll('${ul} .dl')].find(l=>l.querySelector('.dl-nome').textContent===${J(n)})`,
    botaoDl:(n,lugar,ul)=>`(()=>${t.linha(n,ul)}?.querySelector('[data-lugar="${lugar}"]'))()`,
    pct:n=>js(`(()=>{const l=${t.linha(n)};return l?Number(l.querySelector('.dl-barra').getAttribute('aria-valuenow')||-1):-2})()`),
    // o app lê navigator.getGamepads como se houvesse um DualShock ligado
    CONTROLE:"if(!window.__pad){window.__pad={connected:true,index:0,id:'Controle de teste (Vendor: 054c Product: 09cc)',mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};navigator.getGamepads=()=>[window.__pad,null,null,null]}0",
    async aperta(b,quem=t.p,ms=90){const is=J([].concat(b).map(x=>BOT[x]));await quem.js(`for(const i of ${is})window.__pad.buttons[i]={pressed:true,value:1};0`);await dorme(ms);await quem.js(`for(const i of ${is})window.__pad.buttons[i]={pressed:false,value:0};0`);await dorme(90)}
  });
  return t;
};
