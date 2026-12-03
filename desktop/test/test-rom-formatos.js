// 2.8.6: formatos conhecidos dos emuladores contam como ROM na loja (catálogo inventado).
const {classify}=require('../app/catalog-platforms.js');
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FALHA ')+m);if(!c)fails++};
const item=(files,extra={})=>({type:'jogos',id:'teste',title:'Jogo Teste',files:files.map(n=>({name:n,url:'https://example.com/'+n})),...extra});
ok(classify(item(['Jogo (USA).cue','Jogo (USA).bin'])).kind==='rom','PS1 em cue/bin vira ROM');
ok(classify(item(['Jogo.pbp'])).kind==='rom','.pbp vira ROM');
for(const ext of ['cso','rvz','cdi','32x','lnx','ngp','ws','wsc','adf','d64','tzx','sgx','3dsx','gcm','xiso'])ok(classify(item(['Jogo.'+ext])).kind==='rom','.'+ext+' vira ROM');
ok(classify(item(['Jogo.cdi'])).platforms.includes('dc'),'.cdi aponta Dreamcast');
ok(classify(item(['Jogo.pkg'])).kind!=='rom','.pkg de PS4 não vira ROM');
ok(classify(item(['Leia-me.txt'])).kind!=='rom','.txt não vira ROM');
ok(classify(item([],{files:[{name:'',url:'magnet:?xt=urn:btih:0&dn=Jogo%20Teste.cso'}]})).kind==='rom','magnet com .cso vira ROM');
ok(classify(item([],{files:[{name:'',url:'magnet:?xt=urn:btih:0&dn=CUSA00000%20Jogo.iso'}]})).kind!=='rom','magnet de PS4 continua jogo');
console.log(fails?fails+' falha(s)':'TESTE DE FORMATOS OK');process.exit(fails?1:0);
