// Entra no processo principal antes do main.js (electron -r test/real/preparo.js .), só nos testes:
// responde às janelas de escolher arquivo, anota o que o app mandaria o Windows abrir, troca https://arquivos.example.com pelo
// servidor local e corta qualquer outra saída para a internet. O main.js roda sem nenhuma mudança.
const {app,dialog,shell,BrowserWindow}=require('electron'),http=require('http');
const ARQUIVOS=process.env.LUME_TESTE_ARQUIVOS,caixas=[],abertos=[],cortados=new Set();
const daCasa=h=>['127.0.0.1','localhost','[::1]'].includes(h);
const responde=tipo=>async()=>{const r=caixas.shift();abertos.push([tipo,r??null]);return r?{canceled:false,filePaths:[].concat(r),filePath:[].concat(r)[0]}:{canceled:true,filePaths:[]}};
dialog.showOpenDialog=responde('abrir');dialog.showSaveDialog=responde('salvar');
shell.openPath=async p=>{abertos.push(['pasta',p]);return ''};shell.showItemInFolder=p=>{abertos.push(['mostra',p])};shell.openExternal=async u=>{abertos.push(['site',u])};
const busca=globalThis.fetch;
globalThis.fetch=(u,o)=>{
  const alvo=new URL(u?.url||String(u));
  if(alvo.hostname==='arquivos.example.com')return busca(ARQUIVOS+alvo.pathname+alvo.search,o);
  if(daCasa(alvo.hostname))return busca(u,o);
  cortados.add(alvo.hostname);return Promise.resolve(new Response('não tem',{status:404}));
};
app.on('session-created',s=>s.webRequest.onBeforeRequest((d,ok)=>{
  let h='';try{const u=new URL(d.url);if(!/^(https?|wss?):$/.test(u.protocol))return ok({});h=u.hostname}catch{}
  if(h&&!daCasa(h)){cortados.add(h);return ok({cancel:true})}ok({});
}));
http.createServer(async(req,res)=>{
  let s='';for await(const p of req)s+=p;
  const janelas=()=>BrowserWindow.getAllWindows().map(w=>({titulo:w.getTitle(),cheia:w.isFullScreen(),url:w.webContents.getURL(),zoom:w.webContents.getZoomFactor()}));
  const r={'/caixa':()=>caixas.push(JSON.parse(s)),'/abertos':()=>abertos.splice(0),'/semcaixas':()=>caixas.splice(0).length,'/cortados':()=>[...cortados],'/janelas':janelas,
    '/medidas':()=>app.getAppMetrics().map(m=>({tipo:m.type,pid:m.pid,cpu:m.cpu.percentCPUUsage,segundos:m.cpu.cumulativeCPUUsage,mb:Math.round(m.memory.workingSetSize/1024),privada:Math.round((m.memory.privateBytes||0)/1024)})),
    '/frente':()=>{const w=BrowserWindow.getAllWindows().pop();w.show();w.focus();return true}}[req.url];
  res.end(JSON.stringify(r?r()??null:null));
}).listen(Number(process.env.LUME_TESTE_CONTROLE),'127.0.0.1');
