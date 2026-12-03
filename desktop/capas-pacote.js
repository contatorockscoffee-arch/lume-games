// 2.8.0 — leitura do pacote de capas (pasta `capas/` em extraResources, formato em FORMATO-PACOTE-CAPAS.md).
// Com pacote (ao menos uma capa) e SEM o modo dono, o app não busca capa nenhuma: usa só o pacote.
// No modo dono, o banco do dono vem primeiro (é a versão mais nova das escolhas), depois o pacote.
const fs=require('fs');
const path=require('path');
const {pathToFileURL}=require('url');

function createCapasPacote({app,ipcMain,appRoot,ownerEnabled=()=>false,ownerLookup=()=>''}){
  // LUME_CAPAS_PACOTE só existe para os testes automáticos
  const dir=()=>process.env.LUME_CAPAS_PACOTE||(app.isPackaged?path.join(process.resourcesPath,'capas'):path.join(appRoot,'capas'));
  let idx=null;
  function load(){
    if(idx)return idx;
    try{idx=JSON.parse(fs.readFileSync(path.join(dir(),'indice.json'),'utf8'))}catch{idx={}}
    if(!idx||typeof idx!=='object')idx={};
    idx.capas&&typeof idx.capas==='object'||(idx.capas={});
    Array.isArray(idx.gerados)||(idx.gerados=[]);
    idx._gerados=new Set(idx.gerados);
    return idx;
  }
  // descricoes.json do pacote: {"v":1,"itens":{"<console>:<nome>":{descricao,fonte,url,idioma}}}
  let desc=null;
  function descricoes(){
    if(desc)return desc;
    try{const d=JSON.parse(fs.readFileSync(path.join(dir(),'descricoes.json'),'utf8'));desc=d&&typeof d.itens==='object'?d.itens:{}}catch{desc={}}
    return desc;
  }
  const total=()=>{const i=load();return Object.keys(i.capas).length+i.gerados.length};
  const active=()=>total()>0;
  // devolve: URL (file://) da imagem | 'gerada' (o app desenha) | '' (sem informação)
  function lookup(key){
    const own=ownerEnabled()?ownerLookup(key):'';
    if(own)return own;
    const i=load(),id=i.capas[key];
    if(id&&/^[0-9a-f]{8,40}$/i.test(id)){const f=path.join(dir(),'img',id+'.jpg');if(fs.existsSync(f))return pathToFileURL(f).href}
    return i._gerados.has(key)?'gerada':'';
  }
  ipcMain.handle('capas-pacote-estado',()=>({ativo:active(),dono:ownerEnabled(),total:total()}));
  ipcMain.handle('capas-lookup',(_e,keys)=>{
    const out={};
    for(const k of (Array.isArray(keys)?keys:[]).slice(0,20000)){const v=lookup(String(k));if(v)out[k]=v}
    return out;
  });
  return {lookup,active,total,dir,descricoes};
}
module.exports={createCapasPacote};
