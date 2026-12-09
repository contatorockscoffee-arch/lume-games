// Apoio dos testes: um "PC" sem tela, com a lista (acervo.js) e a conta (conta-catalogo.js) de verdade. Dados inventados.
const fs=require('fs'),path=require('path');
const {createAcervo}=require('../acervo');
const {createContaCatalogo}=require('../conta-catalogo');
const {createCloudSync}=require('../cloud-sync');
const MAG='magnet:?xt=urn:btih:'+'0'.repeat(40);
const card=(n,e={})=>({id:'t::'+n,sourceId:'t',title:'Jogo Teste '+n,type:'jogos',serial:'CUSA9'+String(n).padStart(4,'0'),version:'1.00',cover:'',files:[{name:n+'.pkg',url:MAG+'&dn='+n,size:n}],addedAt:n,_p:'pkg|jogo|ps4',_r:1,...e});
const JPG=Buffer.from([0xff,0xd8,0xff,0xe0,9,9,9]);
function fabrica(tmp,n){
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
  return pc;
}
module.exports={fabrica,card,MAG,JPG};
