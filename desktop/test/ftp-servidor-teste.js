// Servidor FTP mínimo, só para os testes (faz o papel do FTP do PS4). Usa uma pasta local como raiz "/".
// Comandos: USER PASS SYST FEAT OPTS TYPE STRU PWD CWD CDUP EPSV PASV LIST NLST STOR RETR SIZE MDTM DELE MKD RMD RNFR RNTO NOOP QUIT.
const net=require('net');
const fs=require('fs');
const path=require('path');

function startFtpServer(root,{port=0}={}){
  const server=net.createServer(socket=>{
    let cwd='/',renameFrom=null,pasv=null,pasvSocket=null,pending=null;
    const reply=(code,text)=>socket.write(code+' '+text+'\r\n');
    const real=p=>{const abs=path.posix.resolve(cwd,p||'.');const r=path.join(root,...abs.split('/').filter(Boolean));if(!r.startsWith(path.resolve(root)))throw new Error('fora');return {abs,real:r}};
    const lsLine=(name,st)=>{const d=st.mtime;const mon=d.toLocaleString('en-US',{month:'short'});return (st.isDirectory()?'drwxr-xr-x':'-rw-r--r--')+' 1 ps4 ps4 '+String(st.size).padStart(12)+' '+mon+' '+String(d.getDate()).padStart(2)+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+' '+name};
    function openPassive(){
      return new Promise(resolve=>{
        pasv?.close();pasvSocket=null;pending=null;
        pasv=net.createServer(s=>{pasvSocket=s;if(pending){const p=pending;pending=null;p(s)}});
        pasv.listen(0,'127.0.0.1',()=>resolve(pasv.address().port));
      });
    }
    const dataSocket=()=>new Promise(resolve=>{if(pasvSocket){const s=pasvSocket;pasvSocket=null;resolve(s)}else pending=resolve});
    reply(220,'Lume FTP de teste');
    let buffer='';
    socket.on('data',async chunk=>{
      buffer+=chunk.toString('utf8');
      let i;
      while((i=buffer.indexOf('\r\n'))>=0){
        const line=buffer.slice(0,i);buffer=buffer.slice(i+2);
        const [cmd,...rest]=line.split(' ');const arg=rest.join(' ');
        try{await handle(cmd.toUpperCase(),arg)}catch(error){reply(550,error.message||'erro')}
      }
    });
    socket.on('error',()=>{});
    socket.on('close',()=>pasv?.close());
    async function handle(cmd,arg){
      switch(cmd){
        case 'USER':return reply(331,'senha');
        case 'PASS':return reply(230,'ok');
        case 'SYST':return reply(215,'UNIX Type: L8');
        case 'FEAT':socket.write('211-Recursos\r\n UTF8\r\n SIZE\r\n EPSV\r\n');return reply(211,'Fim');
        case 'OPTS':case 'TYPE':case 'STRU':case 'NOOP':return reply(200,'ok');
        case 'PWD':return reply(257,'"'+cwd+'"');
        case 'CWD':{const {abs,real:r}=real(arg);if(!fs.existsSync(r)||!fs.statSync(r).isDirectory())return reply(550,'sem pasta');cwd=abs;return reply(250,'ok')}
        case 'CDUP':cwd=path.posix.dirname(cwd);return reply(250,'ok');
        case 'EPSV':{const p=await openPassive();return reply(229,'Entering Extended Passive Mode (|||'+p+'|)')}
        case 'PASV':{const p=await openPassive();return reply(227,'Entering Passive Mode (127,0,0,1,'+(p>>8)+','+(p&255)+')')}
        case 'LIST':case 'NLST':{
          const target=arg.replace(/^-a\s*/,'');const {real:r}=real(target||'.');
          const lines=fs.readdirSync(r).map(n=>cmd==='NLST'?n:lsLine(n,fs.statSync(path.join(r,n))));
          reply(150,'lista');const s=await dataSocket();s.end(lines.join('\r\n')+(lines.length?'\r\n':''));s.on('close',()=>reply(226,'ok'));return;
        }
        case 'STOR':{ // devagar de propósito (~3 MB/s), para o teste conseguir ver o progresso
          const {real:r}=real(arg);reply(150,'envie');const s=await dataSocket();const out=fs.createWriteStream(r);
          s.on('data',c=>{out.write(c);s.pause();setTimeout(()=>s.resume(),Math.ceil(c.length/3000))});
          s.on('end',()=>out.end());out.on('finish',()=>reply(226,'ok'));return}
        case 'RETR':{const {real:r}=real(arg);if(!fs.existsSync(r))return reply(550,'sem arquivo');reply(150,'enviando');const s=await dataSocket();fs.createReadStream(r).pipe(s);s.on('close',()=>reply(226,'ok'));return}
        case 'SIZE':{const {real:r}=real(arg);if(!fs.existsSync(r))return reply(550,'sem arquivo');return reply(213,String(fs.statSync(r).size))}
        case 'MDTM':{const {real:r}=real(arg);const d=fs.statSync(r).mtime;return reply(213,d.toISOString().replace(/[-:T]/g,'').slice(0,14))}
        case 'DELE':{const {real:r}=real(arg);fs.unlinkSync(r);return reply(250,'ok')}
        case 'MKD':{const {abs,real:r}=real(arg);fs.mkdirSync(r);return reply(257,'"'+abs+'" criada')}
        case 'RMD':{const {real:r}=real(arg);fs.rmdirSync(r);return reply(250,'ok')}
        case 'RNFR':{const {real:r}=real(arg);if(!fs.existsSync(r))return reply(550,'sem item');renameFrom=r;return reply(350,'ok')}
        case 'RNTO':{const {real:r}=real(arg);fs.renameSync(renameFrom,r);renameFrom=null;return reply(250,'ok')}
        case 'QUIT':reply(221,'tchau');return socket.end();
        default:return reply(502,'não implementado');
      }
    }
  });
  return new Promise(resolve=>server.listen(port,'127.0.0.1',()=>resolve({server,port:server.address().port,close:()=>server.close()})));
}
module.exports={startFtpServer};
