// Mede os quadros (requestAnimationFrame) com a direção segurada no controle: estante, grade de 20.000 jogos e Loja com 20.000
// itens, com e sem o fundo animado. Os números valem para esta máquina e este navegador.   Uso: node test/tela/medir.js
const {cria}=require('./servidor'),{abre,dorme}=require('./navegador');
const SEGURA=`(async(bs,ms,volta)=>{
  const pad=window.__pad=window.__pad||{connected:true,index:0,id:'teste',mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};navigator.getGamepads=()=>[pad];
  const t=[],longas=[],obs=new PerformanceObserver(l=>{for(const e of l.getEntries())longas.push(Math.round(e.duration))});try{obs.observe({type:'longtask'})}catch{}
  // a página da Loja tem 150 itens e acaba logo: com volta, a direção troca a cada 1,5 s para nunca medir parado
  const aperta=(b,v)=>{if(b!==null)pad.buttons[b]={pressed:v,value:+v}};let agora=bs;aperta(agora,true);
  const troca=volta===undefined?0:setInterval(()=>{aperta(agora,false);agora=agora===bs?volta:bs;aperta(agora,true)},1500);let antes=performance.now();const fim=antes+ms;
  await new Promise(r=>{const q=a=>{t.push(a-antes);antes=a;a<fim?requestAnimationFrame(q):r()};requestAnimationFrame(q)});
  clearInterval(troca);aperta(agora,false);obs.disconnect();t.shift();const o=[...t].sort((a,b)=>a-b),p=x=>+o[Math.min(o.length-1,Math.floor(o.length*x))].toFixed(1);
  return {quadros:t.length,fps:+(1000*t.length/t.reduce((a,b)=>a+b,0)).toFixed(1),mediana:p(.5),p95:p(.95),p99:p(.99),pior:p(1),acima_de_25ms:t.filter(x=>x>25).length,tarefas_longas:longas.length};
})`;
(async()=>{
  const s=await cria(),n=await abre(),p=await n.pagina(),saida=[];
  try{
    await p.tamanho(1920,1080);await p.chama('Page.navigate',{url:s.url+'/index.html?cenario=muitos'});const t0=Date.now();await p.ate("document.readyState==='complete'&&window.lumeAdminUi&&state.items.length>=20000&&lumeRetroUi.library.games.length>=20000",60000);console.log('20.000 + 20.000 itens prontos em',Date.now()-t0,'ms');await p.js('lumeAbertura.pular();lumeSom.muda({mudo:true},false);0');await dorme(2500);
    for(const fundo of [true,false]){
      await p.js(`lumeFundo.liga(${fundo});0`);
      for(const [nome,prepara,b,volta] of [['estante parada',"void lumeNav.show('jogos')",null],['estante, direita segurada',"void lumeNav.show('jogos')",15],['grade de 20.000, baixo segurado',"void lumeNav.show('tudo')",13],['Loja de 20.000, baixo e cima',"void lumeNav.show('loja')",13,12]]){
        await p.js(prepara);await dorme(1200);await p.js("lumePad.firstIn()?.focus();scrollTo(0,0)");await dorme(500);const r=await p.js(`${SEGURA}(${b},6000,${volta})`);saida.push({tela:nome,fundo:fundo?'ligado':'desligado',...r,nos:await p.js("document.querySelectorAll('*').length")});
      }
    }
    console.table(saida);if(p.erros.length)console.log(p.erros.slice(0,5));
  }finally{await n.fecha();await s.fecha()}process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
