// Testa a sincronização de saves (cloud-sync.js) contra o servidor de verdade (cloud/server.js do lume-games),
// rodando localmente numa porta aleatória, com dados numa pasta temporária. Sem Electron e sem ROMs.
// Uso: node test/test-cloud.js [caminho do cloud/server.js]
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');
const {createCloudSync}=require('../cloud-sync');

const serverJs=path.resolve(process.argv[2]||path.join(__dirname,'..','..','lume-games','cloud','server.js'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lume-nuvem-'));
const profile=path.join(tmp,'perfil'),serverData=path.join(tmp,'servidor');
const port=19000+Math.floor(Math.random()*900);
const API='http://127.0.0.1:'+port;
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failed=0;
const check=(name,ok,detail)=>{if(!ok)failed++;console.log(ok?'OK   ':'FALHA',name,detail===undefined?'':JSON.stringify(detail))};

const GAME='uCity (World) (v1.3)';
const SRM='saves/gbc/'+GAME+'.srm';
const localSrm=()=>path.join(profile,'retro','saves','gbc',GAME+'.srm');
const localState=()=>path.join(profile,'retro','states','gbc',GAME+'.state');
const writeLocal=(file,data,mtimeSec)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);if(mtimeSec)fs.utimesSync(file,mtimeSec,mtimeSec)};

async function api(method,route,{token,body,headers={}}={}){
  const r=await fetch(API+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body&&!Buffer.isBuffer(body)?{'content-type':'application/json'}:{}),...headers},body:body===undefined?undefined:(Buffer.isBuffer(body)?body:JSON.stringify(body))});
  const buf=Buffer.from(await r.arrayBuffer());let json=null;try{json=JSON.parse(buf.toString())}catch{}
  return {status:r.status,json,buf,headers:r.headers};
}
const ps4Put=(token,p,data,mtime,base)=>api('PUT','/saves/file?p='+encodeURIComponent(p)+'&mtime='+mtime,{token,body:data,headers:{'content-type':'application/octet-stream','x-lume-base':base}});

(async()=>{
  process.env.LUME_API_URL=API;
  const server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(port),LUME_DB:path.join(serverData,'data.json'),LUME_SAVES_DIR:path.join(serverData,'saves'),LUME_SESSION_SECRET:'teste-local-'+crypto.randomBytes(8).toString('hex')},stdio:['ignore','pipe','inherit']});
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('exit',()=>reject(new Error('servidor não subiu')))});
  // safeStorage de mentira (no app é o do Windows): só para conferir que o token não fica em texto puro.
  const safeStorage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from('cifrado:'+Buffer.from(s).toString('base64')),decryptString:b=>Buffer.from(b.toString().slice(8),'base64').toString()};
  let playing=null;
  const statuses=[];
  const cloud=createCloudSync({app:{getPath:()=>profile},ipcMain:null,safeStorage,send:(_c,s)=>statuses.push(s),isPlaying:(c,b)=>playing===c+'/'+b});
  try{
    // 1. sem conta: nada sobe
    writeLocal(localState(),Buffer.from('estado antes da conta'));
    const skipped=await cloud.sync();
    check('Sem conta conectada nada é enviado',skipped.skipped===true,skipped);

    // 2. criar conta pelo desktop
    const status=await cloud.registerAccount('saves@exemplo.com','senha-forte-123');
    await cloud.sync();
    const conta=fs.readFileSync(path.join(profile,'cloud','conta.json'),'utf8');
    check('Conta criada e conectada',status.connected&&status.email==='saves@exemplo.com');
    check('Senha não fica salva; token cifrado (safeStorage)',!conta.includes('senha-forte-123')&&!/"token"/.test(conta)&&/"tokenEnc"/.test(conta));
    const userToken=safeStorage.decryptString(Buffer.from(JSON.parse(conta).tokenEnc,'base64'));

    // 3. "Conectar aparelho": o PS4 mostra o código, o desktop confirma
    const start=await api('POST','/device/start',{body:{name:'PS4 da sala'}});
    const approved=await cloud.approve(start.json.code.slice(0,3)+'-'+start.json.code.slice(3).toLowerCase());
    const poll=await api('GET','/device/poll?id='+start.json.pollId);
    check('Conectar aparelho pelo código (com hífen/minúsculas)',approved.device==='PS4 da sala'&&poll.status===200&&poll.json.token,{codigo:start.json.code});
    let wrong=null;try{await cloud.approve('ZZZZZZ')}catch(e){wrong=e.message}
    check('Código errado dá mensagem clara',/não encontrado|expirado/i.test(wrong||''),wrong);
    const ps4=poll.json.token;

    // 4. o PS4 envia um .srm -> aparece no desktop
    const A=Buffer.alloc(131072);for(let i=0;i<A.length;i++)A[i]=(i*7+13)&255;
    const ps4Mtime=Math.floor(Date.now()/1000)-3600;
    check('PS4 envia o save',(await ps4Put(ps4,SRM,A,ps4Mtime,'none')).status===200);
    await ps4Put(ps4,'states/ps4/gbc/'+GAME+'.state',Buffer.from('estado do ps4'),ps4Mtime,'none');
    await ps4Put(ps4,'saves/msx/Outro Jogo.srm',Buffer.from('msx'),ps4Mtime,'none');
    let r=await cloud.sync();
    const got=fs.existsSync(localSrm())?fs.readFileSync(localSrm()):null;
    check('Save do PS4 aparece no desktop (bytes iguais)',got&&sha(got)===sha(A),r);
    check('Data do arquivo = data do PS4',got&&Math.abs(fs.statSync(localSrm()).mtimeMs/1000-ps4Mtime)<2);
    check('Estado do PS4 não vem para o desktop',!fs.existsSync(path.join(profile,'retro','states','ps4'))&&fs.readdirSync(path.join(profile,'retro','states','gbc')).length===1);
    check('Console que o desktop não tem (MSX) é ignorado',!fs.existsSync(path.join(profile,'retro','saves','msx')));
    let list=(await api('GET','/saves',{token:userToken})).json.files.map(f=>f.path);
    check('Estado do desktop subiu em states/desktop/',list.includes('states/desktop/gbc/'+GAME+'.state'),list);

    // 5. o desktop muda o save -> sobe
    const B=Buffer.from(A);B[0]=99;writeLocal(localSrm(),B);
    r=await cloud.sync();
    let cloudNow=(await api('GET','/saves/file?p='+encodeURIComponent(SRM),{token:ps4})).buf;
    check('Save do desktop sobe para a nuvem',sha(cloudNow)===sha(B)&&r.up===1,r);
    r=await cloud.sync();
    check('Sem mudanças: tudo em dia',r.up===0&&r.down===0&&r.message==='Nuvem: tudo em dia.',r.message);

    // 6. conflito, a nuvem é mais nova -> baixa e guarda .bak do desktop
    const C=Buffer.from(A);C[0]=1;
    check('PS4 envia versão nova',(await ps4Put(ps4,SRM,C,Math.floor(Date.now()/1000)+600,sha(B))).status===200);
    const D=Buffer.from(A);D[0]=2;writeLocal(localSrm(),D);
    r=await cloud.sync();
    const baks=fs.readdirSync(path.dirname(localSrm())).filter(f=>f.endsWith('.bak'));
    check('Conflito (nuvem mais nova): desktop recebe a do PS4',sha(fs.readFileSync(localSrm()))===sha(C)&&r.conflicts===1,r.message);
    check('Conflito: cópia do desktop guardada como .bak',baks.length===1&&/\.srm\.desktop-\d+\.bak$/.test(baks[0])&&sha(fs.readFileSync(path.join(path.dirname(localSrm()),baks[0])))===sha(D),baks);

    // 7. conflito, o desktop é mais novo -> sobe com force e a nuvem guarda a anterior
    const E=Buffer.from(A);E[0]=3;
    await ps4Put(ps4,SRM,E,1000,sha(C));
    const F=Buffer.from(A);F[0]=4;writeLocal(localSrm(),F);
    r=await cloud.sync();
    cloudNow=(await api('GET','/saves/file?p='+encodeURIComponent(SRM),{token:ps4})).buf;
    const users=fs.readdirSync(path.join(serverData,'saves'));
    const olds=fs.readdirSync(path.join(serverData,'saves',users[0],'blobs')).filter(f=>f.endsWith('.old'));
    check('Conflito (desktop mais novo): nuvem fica com a do desktop',sha(cloudNow)===sha(F)&&r.conflicts===1,r.message);
    check('Nuvem guarda versões anteriores',olds.length>=1,olds.length);
    list=(await api('GET','/saves',{token:userToken})).json.files.map(f=>f.path);
    check('.bak e .tmp não sobem',!list.some(p=>/\.(bak|tmp)$/.test(p)),list);

    // 8. jogo aberto: não mexe no save até fechar
    const G=Buffer.from(A);G[0]=5;
    await ps4Put(ps4,SRM,G,Math.floor(Date.now()/1000)+1200,sha(F));
    playing='gbc/'+GAME;
    await cloud.sync();
    check('Jogo aberto: save não é trocado no meio do jogo',sha(fs.readFileSync(localSrm()))===sha(F));
    playing=null;
    await cloud.sync();
    check('Jogo fechado: save do PS4 chega',sha(fs.readFileSync(localSrm()))===sha(G));

    // 9. sessão inválida -> desconecta e avisa
    const conta2=JSON.parse(fs.readFileSync(path.join(profile,'cloud','conta.json'),'utf8'));
    conta2.tokenEnc=safeStorage.encryptString('abc.def').toString('base64');
    fs.writeFileSync(path.join(profile,'cloud','conta.json'),JSON.stringify(conta2));
    const cloud2=createCloudSync({app:{getPath:()=>profile},ipcMain:null,safeStorage});
    r=await cloud2.sync();
    check('Sessão inválida: desconecta e pede login de novo',!cloud2.status().connected&&/expirou/.test(cloud2.status().last.message),cloud2.status().last.message);

    // 10. servidor fora do ar: mensagem clara, nada quebra
    const cloud3=createCloudSync({app:{getPath:()=>profile},ipcMain:null,safeStorage});
    await cloud3.login('saves@exemplo.com','senha-forte-123');
    server.kill();await sleep(300);
    r=await cloud3.sync();
    check('Servidor fora do ar: mensagem de sem conexão',/Sem conexão/.test(r.error||''),r.error);
    check('Status enviado para a tela',statuses.length>0&&statuses.some(s=>s.syncing));
  }catch(error){check('Erro inesperado',false,String(error.stack||error))}
  finally{server.kill();fs.rmSync(tmp,{recursive:true,force:true})}
  console.log(failed?failed+' falha(s).':'TESTE DA NUVEM OK');
  process.exit(failed?1:0);
})();
