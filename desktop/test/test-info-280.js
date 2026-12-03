// 2.8.0: regras de pedido/espera da busca de descrições (loja-info.js), sem abrir o app e sem internet.
// Usa as constantes curtas do modo de teste (LUME_LOJA_CAPAS_TESTE aponta para um endereço local qualquer).
// Uso: node test/test-info-280.js
process.env.LUME_LOJA_CAPAS_TESTE='http://127.0.0.1:1';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {createLojaInfo}=require('../loja-info.js');
let failures=0;
const step=(name,ok,detail)=>{if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail).slice(0,300):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const res=(status,body,headers={})=>({status,ok:status>=200&&status<300,headers:{get:k=>headers[k]??headers[String(k).toLowerCase()]??null},json:async()=>body});
const ptPage=title=>({title,extract:title.replace(/ \(.*\)$/,'')+' é um jogo eletrônico de aventura inventado, com fases coloridas e chefes gigantes.'});
function make(tmp,fetchImpl){
  const events=[],handlers={};
  const info=createLojaInfo({app:{getPath:()=>tmp,getVersion:()=>'2.8.0'},ipcMain:{handle:(n,f)=>handlers[n]=f},shell:{},fetchImpl,
    getWindow:()=>({isDestroyed:()=>false,webContents:{send:(ch,d)=>events.push([ch,d])}})});
  return {info,events,handlers};
}
const fresh=()=>fs.mkdtempSync(path.join(os.tmpdir(),'lume-info-280-'));
const readJson=(tmp,n)=>{try{return JSON.parse(fs.readFileSync(path.join(tmp,'cache','loja-info',n),'utf8'))}catch{return null}};

(async()=>{
  // 1) 3 limites seguidos: espera de verdade, mostra o tempo que falta, desacelera e continua do mesmo pedido
  {
    const tmp=fresh();let calls=0;const seen=[];
    const {info,events}=make(tmp,async(url,opts)=>{
      seen.push({url:String(url),headers:opts.headers});calls++;
      if(calls<=3)return res(429,{},{'Retry-After':'0'});
      const titles=new URLSearchParams(String(url).split('?')[1]).get('titles').split('|');
      return res(200,{query:{pages:titles.map(t=>/jogo eletr/.test(t)?ptPage('Aventura Inventada'+' (jogo eletrônico)'):{title:t,missing:true})}});
    });
    const r=await info.fill([{chave:'nes:aventurainventada',nome:'Aventura Inventada',console:'NES'}]);
    const est=readJson(tmp,'estado.json');
    const pauses=events.filter(([ch,d])=>ch==='loja-info-progress'&&d.paused&&d.retomaEm>Date.now()-1000);
    step('429 três vezes seguidas: a rodada NÃO encerra, repete o mesmo pedido e termina com a descrição',r.pt===1&&!r.canceled&&calls===4&&readJson(tmp,'descricoes.json')?.itens['nes:aventurainventada']?.descricao,{calls,r});
    step('Durante a espera o andamento traz o instante em que volta (para mostrar "volta em N min")',pauses.length>=1,pauses.length);
    step('Depois de 3 limites seguidos o intervalo entre pedidos sobe (1,1 s → 2,5 s; no teste 20 → 60 ms) e fica gravado',est?.wiki?.gap===60,est);
    step('User-Agent no padrão da Wikimedia e o mesmo em Api-User-Agent (versão + URL pública, sem e-mail)',seen.every(s=>/^LumeHomebrew\/2\.8\.0 \(https:\/\/github\.com\/contatorockscoffee-arch\/lume-games; catalogo de jogos\) fetch$/.test(s.headers['User-Agent'])&&s.headers['Api-User-Agent']===s.headers['User-Agent']&&!/@/.test(s.headers['User-Agent'])),seen[0].headers['User-Agent']);
  }
  // 2) a pausa sobrevive a fechar e abrir o app (estado.json): o primeiro pedido espera o que faltava
  {
    const tmp=fresh();fs.mkdirSync(path.join(tmp,'cache','loja-info'),{recursive:true});
    fs.writeFileSync(path.join(tmp,'cache','loja-info','estado.json'),JSON.stringify({wiki:{until:Date.now()+700,gap:60}}));
    let firstAt=0;const {info}=make(tmp,async url=>{if(!firstAt)firstAt=Date.now();return res(200,{query:{pages:[]}})});
    const st=await info.stats();const ativa=st.retomaEm>Date.now();const t0=Date.now();
    await info.fill([{chave:'nes:x',nome:'Jogo Qualquer',console:'NES'}]);
    step('Reabrir o app no meio de uma pausa: o andamento mostra quanto falta e o 1º pedido só sai depois dela',ativa&&firstAt-t0>=550,{espera:firstAt-t0,ativa});
  }
  // 3) parar durante a pausa: cancela rápido e NÃO marca o jogo como "sem fonte"
  {
    const tmp=fresh();
    const {info,handlers}=make(tmp,async()=>res(429,{},{'Retry-After':'0'}));
    const p=info.fill([{chave:'nes:y',nome:'Outro Jogo',console:'NES'}]);
    await sleep(120);await handlers['loja-info-cancel']();
    const t0=Date.now();const r=await p;
    const miss=readJson(tmp,'semdescricao.json')||{};
    step('Parar durante a espera encerra logo e não marca o jogo como sem fonte (ele volta na próxima rodada)',r.canceled&&Date.now()-t0<1500&&!miss['nes:y'],{r,miss:Object.keys(miss)});
  }
  // 4) poucos pedidos: 11 jogos sem artigo = 2 lotes pt + 2 lotes en + 11 buscas em português (nunca 1 pedido por idioma por jogo)
  {
    const tmp=fresh();const kinds={titles:0,search:0,pt:0,en:0};
    const {info}=make(tmp,async url=>{
      const u=String(url),q=new URLSearchParams(u.split('?')[1]);
      if(q.get('titles')){kinds.titles++;return res(200,{query:{pages:q.get('titles').split('|').map(t=>({title:t,missing:true}))}})}
      kinds.search++;if(/\/wiki\/en/.test(u))kinds.en++;else kinds.pt++;return res(200,{query:{pages:[]}});
    });
    const list=Array.from({length:11},(_,i)=>({chave:'nes:j'+i,nome:'Jogo Inexistente Numero '+i,console:'NES'}));
    const r=await info.fill(list);
    step('Pedidos em lote: 11 jogos → 2 lotes de título em pt, 2 em en e 11 buscas só em português (24 pedidos, não 44)',kinds.titles===4&&kinds.search===11&&kinds.en===0&&r.none===11,kinds);
    const st=await info.stats();
    step('Contagens reais: sem fonte = 11 (para a tela mostrar o andamento)',st.semFonte===11&&st.prontas===0,st);
  }
  console.log(failures?failures+' falha(s).':'ESPERA E PEDIDOS 2.8.0 OK');
  process.exit(failures?1:0);
})();
