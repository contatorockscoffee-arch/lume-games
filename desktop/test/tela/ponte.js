// Entra no <head> antes de tudo: faz o preload.js de verdade falar com servidor.js no lugar do Electron.
(()=>{
  const cenario=new URLSearchParams(location.search).get('cenario')||'comum',ouvintes=new Map();
  if(!localStorage.__teste){localStorage.__teste=1;for(const [k,v] of Object.entries(window.__guardado||{}))localStorage.setItem(k,JSON.stringify(v))}
  const chama=async(canal,...args)=>{
    const r=await(await fetch('/ipc?cenario='+cenario,{method:'POST',body:JSON.stringify({canal,args})})).json();
    if('erro' in r)throw new Error("Error invoking remote method '"+canal+"': Error: "+r.erro);return r.valor;
  };
  const sendSync=(canal,...args)=>{const x=new XMLHttpRequest();x.open('POST','/ipc?cenario='+cenario,false);x.send(JSON.stringify({canal,args}));const r=JSON.parse(x.responseText);return 'erro' in r?{erro:r.erro}:r.valor};
  const ipcRenderer={invoke:chama,sendSync,send:(c,...a)=>void chama(c,...a),on:(c,f)=>{if(!ouvintes.has(c))ouvintes.set(c,[]);ouvintes.get(c).push(f)}};
  window.__recebe=(c,v)=>{for(const f of ouvintes.get(c)||[])f({},v)};
  new EventSource('/eventos?cenario='+cenario).onmessage=e=>window.__recebe(...JSON.parse(e.data));
  const pecas={ipcRenderer,webUtils:{getPathForFile:()=>''},webFrame:{clearCache(){}},contextBridge:{exposeInMainWorld:(n,v)=>{window[n]=v}}};
  ((require,process)=>{
  /*PRELOAD*/
  })(()=>pecas,{env:{}});
})();
