// Dados INVENTADOS das telas de teste: catálogo, jogos retro, fila, histórico. Nada vem de catálogo de verdade.
const {CONSOLES}=require('../../retro-consoles');
const NOMES=['Vale das Marés','Aurora Cromada','Farol do Norte','Circuito Meia-Noite','Jardim de Pedra','Órbita Baixa','Último Trem','Estrada de Vidro','Nuvem Partida','Coração de Corda','Torre Sem Fim','Maré de Papel'];
const LONGO='Crônicas Intermináveis do Reino Esquecido e a Lenda da Espada Que Ninguém Conseguiu Levantar, Edição Definitiva de Aniversário';
const DICAS=[['PS4','pkg'],['PS2','iso'],['SNES','sfc'],['PS1','chd'],['GBA','gba'],['Mega Drive','md'],['N64','z64'],['PS3','pkg']];
function catalogo(n=60){
  const t=[];
  for(let i=0;i<n;i++){
    const [dica,ext]=DICAS[i%DICAS.length],serial=dica==='PS4'?'CUSA9'+String(i%10000).padStart(4,'0'):'';
    const title=i===3?LONGO:i===11?'Superpalavraextremamentecompridaesemnenhumespaçoparaquebrar':NOMES[i%NOMES.length]+(i<NOMES.length?'':' '+(i+1));
    const size=1048576*((i*37)%9000+3),zip=i%9===5;
    t.push({id:'teste::'+i,sourceId:'teste-inventado.json',title,creator:serial,serial,version:i%4?'':'1.0'+i%10,region:i%3?'':'USA',year:i%5?String(1990+i%30):'',genre:['Ação','Corrida','RPG',''][i%4],
      type:'jogos',contentKind:i%17===8?'homebrew':'',platformHints:dica,cover:'',description:i%3?'':'Jogo inventado para testar a tela. Explore lugares que não existem e encontre pessoas imaginárias.',
      files:Array.from({length:i===4?6:1},(_,f)=>({name:'jogo-teste-'+i+(f?'-'+f:'')+'.'+(zip?'zip':ext),size,url:(i%6===2?'magnet:?xt=urn:btih:'+String(i).padStart(40,'0')+'&dn=teste':'https://example.com/jogo-teste-'+i+'-'+f+'.'+(zip?'zip':ext)),source:'original'})),
      formats:[zip?'ZIP':ext.toUpperCase()],totalSize:size,addedAt:1700000000000-i*60000});
  }
  return t;
}
const consoles=()=>CONSOLES.map(c=>({id:c.id,kind:c.kind,label:c.label,short:c.short,name:c.name,maker:c.maker,year:c.year,color:c.color,core:c.core,bios:c.bios||null,
  video:c.kind==='web'?{scales:[0,1,2]}:{scales:[]},emulator:c.emulator?{name:c.emulator.name,site:c.emulator.site,note:c.emulator.note||'',exe:'',bundled:c.emulator.bundled?{version:'1.0',license:'GPL'}:null}:null}));
function biblioteca(n=40){
  const cs=['snes','ps2','ps1','gba','megadrive','n64','nes','arcade','ps3','segacd'],por=Object.fromEntries(CONSOLES.map(c=>[c.id,c])),games=[];
  for(let i=0;i<n;i++){
    const c=por[cs[i%cs.length]],title=i===2?LONGO:NOMES[(i*5)%NOMES.length]+(i<12?'':' '+(i+1));
    games.push({id:(i+1).toString(16).padStart(20,'0'),console:c.id,consoleLabel:c.label,consoleName:c.name,file:'jogo'+i+'.'+c.ext[0],base:'jogo'+i,size:1048576*(i%700+1),mtime:0,title,fullTitle:title,
      genre:i%2?'Ação':'',developer:i%3?'Estúdio Inventado':'',year:String(1990+i%20),players:'1-2',summary:i%2?'Resumo inventado.':'',matchedKey:'',hasBoxart:null,...(i%8===7?{source:'D:/Jogos Teste',location:'D:/Jogos Teste/jogo'+i}:{})});
  }
  games.sort((a,b)=>a.title.localeCompare(b.title,'pt-BR'));
  return {romRoot:'C:/Lume Teste/roms',games,sources:n?[{id:'f1',path:'D:/Jogos Teste',online:true,count:5,unknownCount:2,scannedAt:1700000000000},{id:'f2',path:'E:/Pasta com um nome bastante comprido que não cabe inteiro/roms antigas',online:false,count:0,unknownCount:0,scannedAt:1700000000000}]:[],consoles:consoles()};
}
// o que fica guardado no navegador do app (localStorage): fila, histórico, baixados
function guardado(){
  const c=catalogo(40),pasta='C:\\Lume Teste\\Downloads',job=(i,extra)=>({id:'fila-'+i,item:c[i],file:c[i].files[0],directory:pasta,status:'queued',message:'',done:0,total:c[i].files[0].size,...extra});
  const copia=i=>({path:pasta+'\\'+c[i].files[0].name,name:c[i].files[0].name,size:c[i].files[0].size});
  return {
    'lume-desktop-download-queue-v1':[job(0,{status:'paused',done:1200000,total:3145728}),job(3,{status:'error',message:'O servidor respondeu 404.'}),job(1,{status:'paused',archiveLogin:true,message:'O Internet Archive pede login para este arquivo.'})],
    'meu-acervo-download-history-v1':[8,1,3,9].map((i,n)=>({id:'h'+i,title:c[i].title,item:{id:c[i].id,type:'jogos',title:c[i].title},file:c[i].files[0],startedAt:1700000000000-n*864e5,status:n===1?'error':n===2?'interrupted':'done',message:n===1?'A conexão caiu no meio do download.':n===2?'O Lume fechou antes de terminar.':'Arquivo salvo.'})),
    'meu-acervo-local-library-v1':[8,3,16].map(i=>({id:c[i].id,type:'jogos',title:c[i].title,serial:c[i].serial,providerTitle:'',filename:c[i].files[0].name,copy:copia(i),savedAt:1700000000000})),
    'lume-jogados-v1':{['rom:'+'1'.padStart(20,'0')]:1700000000000,['rom:'+'4'.padStart(20,'0')]:1690000000000}
  };
}
// Lista de TV inventada (3.4.0): canais ao vivo, filmes e séries, só em example.com.
function listaTv(){
  const l=['#EXTM3U'],grupo=(g,n)=>'#EXTINF:-1 group-title="'+g+'",'+n;
  ['Notícias Teste','Esportes Teste','Filmes Abertos Teste','Infantil Teste'].forEach((g,gi)=>{for(let i=1;i<=8;i++)l.push(grupo(g,'Canal Teste '+(gi*8+i)),'http://example.com/live/u/p/'+(gi*8+i)+'.ts')});
  ['Lançamentos Teste','Ação Teste','Comédia Teste','Drama Teste','Terror Teste','Documentários Teste'].forEach((g,gi)=>{for(let i=1;i<=12;i++)l.push(grupo(g,'Filme Teste '+(gi*12+i)+(i===3?' com um nome bem comprido para ver a linha quebrar':'')+' - 2026'),'http://example.com/movie/u/p/'+(gi*12+i)+'.mp4')});
  for(let s=1;s<=10;s++)for(let e=1;e<=3;e++)l.push(grupo(s%2?'Séries Teste':'Novelas Teste','Série Teste '+s+' S01 E0'+e),'http://example.com/series/u/p/'+s+'-'+e+'.mp4');
  return l.join('\n')+'\n';
}
module.exports={listaTv,catalogo,biblioteca,consoles,guardado,LONGO};
