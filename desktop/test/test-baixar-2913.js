// 2.9.13: o botão Baixar do painel do jogo. Na 2.9.12 o código chamava uma função que não existia em
// nenhum arquivo (refreshDownloadOption) e todo download no PC parava antes de começar. Os testes só liam
// o texto do código; este executa o downloadDesktop de verdade. Dados inventados.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const fonte=fs.readFileSync(path.join(__dirname,'../app/catalog-tools.js'),'utf8').replace(/\r\n/g,'\n');
const i=fonte.indexOf('const downloadOne=downloadDesktop;'),f=fonte.indexOf('\n};',i);
assert(i>=0&&f>i,'trecho do downloadDesktop não encontrado');

async function baixar(item,file,extrair){
  const chamadas=[];
  const ctx=vm.createContext({
    window:{lumeDeveExtrair:()=>extrair,desktop:{downloadExtract:async(id,nomes,urls)=>{chamadas.push(['extrair',id,[...nomes],urls&&[...urls]]);return{path:'C:/teste'}}}},
    archiveVolumes:(files,file)=>[file.name],allowRepeatDownload:async()=>true,startTransfer:()=>true,cancelTransfer(){},
    fileUrl:(item,file)=>file.url,preferences:{downloadDirectory:'C:/teste'},recordLocalCopy(){},
    showExtractedResult:p=>chamadas.push(['pronto',p]),showToast:m=>chamadas.push(['aviso',m]),failTransfer:e=>chamadas.push(['falha',String(e)]),
    original:async(item,file,opcoes)=>{chamadas.push(['direto',item.title,file.url,opcoes&&opcoes.extrair])},
  });
  vm.runInContext('var downloadDesktop=original;\n'+fonte.slice(i,f+3),ctx);
  await ctx.downloadDesktop(item,file);
  return JSON.parse(JSON.stringify(chamadas));
}

(async()=>{
  const web={name:'teste.pkg',url:'https://example.com/teste.pkg'};
  assert.deepStrictEqual(await baixar({id:'a',title:'Jogo Teste',files:[web]},web,false),[['direto','Jogo Teste',web.url,null]]);
  const magnet={name:'teste.zip',url:'magnet:?xt=urn:btih:'+'0'.repeat(40)};
  assert.deepStrictEqual(await baixar({id:'b',title:'Torrent Teste',files:[magnet]},magnet,true),[['direto','Torrent Teste',magnet.url,true]]);
  const zip={name:'teste.zip',url:'https://example.com/teste.zip'};
  assert.deepStrictEqual(await baixar({id:'c',sourceId:'s',title:'Zip Teste',files:[zip]},zip,true),[['extrair','c',['teste.zip'],[zip.url]],['pronto','C:/teste']]);
  console.log('ok: Baixar no PC começa por link, por torrent e com extração');
})().catch(e=>{console.error('FALHOU:',e.message);process.exit(1)});
