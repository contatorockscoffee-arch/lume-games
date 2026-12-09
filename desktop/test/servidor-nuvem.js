// Apoio dos testes: cloud/server.js de verdade numa pasta temporária, com contas inventadas.
const {spawn}=require('child_process');const fs=require('fs'),os=require('os'),path=require('path');
const espera=ms=>new Promise(r=>setTimeout(r,ms));
async function nuvem(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-nuvem-')),porta=await(await import('../../cloud/test-porta.mjs')).portaLivre(),url='http://127.0.0.1:'+porta;
  let p=null,env={};
  const desligar=async()=>{if(!p)return;const f=new Promise(r=>p.once('exit',r));p.kill();await f;p=null};
  const ligar=async extra=>{
    if(extra)env=extra;await desligar();
    p=spawn(process.execPath,[path.join(__dirname,'..','..','cloud','server.js')],{env:{...process.env,PORT:String(porta),LUME_DB:path.join(dir,'db.json'),LUME_SESSION_SECRET:'teste',...env},stdio:'ignore'});
    for(let i=0;i<100;i++){try{if((await fetch(url+'/health')).ok)return}catch{}await espera(100)}
    throw new Error('servidor não ligou');
  };
  const pede=async(m,r,{token,body}={})=>{const x=await fetch(url+r,{method:m,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:x.status,...await x.json().catch(()=>({}))}};
  const conta=async nome=>(await pede('POST','/auth/register',{body:{email:nome+'@teste.invalid',password:'senha-de-teste-123'}})).token;
  const aparelho=async(token,nome)=>{const i=await pede('POST','/device/start',{body:{name:nome}});await pede('POST','/device/approve',{token,body:{code:i.code}});return (await pede('GET','/device/poll?id='+encodeURIComponent(i.pollId))).token};
  await ligar();
  return {url,porta,dir,ligar,desligar,pede,conta,aparelho,fim:async()=>{await desligar();fs.rmSync(dir,{recursive:true,force:true})}};
}
module.exports={nuvem,espera};
