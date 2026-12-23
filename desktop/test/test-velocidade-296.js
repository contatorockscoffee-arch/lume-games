// 2.9.6 — reconexão quando a velocidade despenca, sem cair em loop. Linha do tempo inventada (1 amostra/s).
const assert=require('assert');
const {createSlowWatch}=require('../velocidade');
const MB=1024*1024;

// Simula conexões seguidas. perfil(segundoNaConexao, nDaConexao) = MB/s. Devolve os instantes (s) das reconexões.
function simula({perfil,duracao,canReconnect=()=>true}){
  const w=createSlowWatch();const reconexoes=[];
  let t=0,con=0,bytes=0,inicio=0;
  w.start(0,{canReconnect:canReconnect(0)});
  for(t=1;t<=duracao;t++){
    bytes+=perfil(t-inicio,con)*MB;
    if(w.sample(t*1000,bytes)){reconexoes.push(t);con++;bytes=0;inicio=t;w.start(t*1000,{canReconnect:canReconnect(con)})}
  }
  return {reconexoes,w};
}

// 1) Archive: 15 MB/s e, depois de 5 min, cai para 0,9 MB/s; reconectar volta a 15 MB/s.
{
  const {reconexoes}=simula({duracao:900,perfil:(s)=>s<300?15:0.9});
  assert.ok(reconexoes.length>=1,'tem que reconectar quando cai de 15 para 0,9 MB/s');
  assert.ok(reconexoes[0]>=330&&reconexoes[0]<=345,'reconecta ~30 s depois da queda (foi em '+reconexoes[0]+' s)');
  for(let i=1;i<reconexoes.length;i++)assert.ok(reconexoes[i]-reconexoes[i-1]>=300,'reconexões que ajudam ficam espaçadas pelo próprio download');
}
// 2) Oscilação normal (entre 8 e 16 MB/s) nunca reconecta.
{
  const {reconexoes}=simula({duracao:3600,perfil:(s)=>s%20<10?16:8});
  assert.deepStrictEqual(reconexoes,[],'oscilação normal não pode reconectar');
}
// 3) Quedas curtas (20 s a 0,5 MB/s de vez em quando) não reconectam.
{
  const {reconexoes}=simula({duracao:3600,perfil:(s)=>s>60&&s%120<20?0.5:12});
  assert.deepStrictEqual(reconexoes,[],'queda curta não reconecta');
}
// 4) Reconectar não ajuda (servidor ficou lento de vez): espera dobra, sem loop.
{
  const {reconexoes,w}=simula({duracao:3*3600,perfil:(s,con)=>con===0&&s<300?15:0.8});
  assert.ok(reconexoes.length>=2,'tenta de novo algumas vezes');
  const gaps=reconexoes.slice(1).map((t,i)=>t-reconexoes[i]);
  for(let i=1;i<gaps.length;i++)assert.ok(gaps[i]>=gaps[i-1]-1,'intervalo entre reconexões não diminui: '+gaps.join(','));
  assert.ok(reconexoes.length<=15,'em 3 h no máximo 15 reconexões (foram '+reconexoes.length+')');
  assert.ok(gaps.slice(-3).every(g=>g>=900),'sem melhora, no máximo uma reconexão a cada 15 min: '+gaps.join(','));
  assert.strictEqual(w.cooldown,15*60000,'espera chega ao teto de 15 min');
}
// 5) Download que sempre foi lento (0,8 MB/s) nunca reconecta.
{
  const {reconexoes}=simula({duracao:3600,perfil:()=>0.8});
  assert.deepStrictEqual(reconexoes,[],'abaixo de 1 MB/s desde o início não é queda');
}
// 6) Servidor ignorou o Range (200): essa conexão não reconecta por lentidão.
{
  const {reconexoes}=simula({duracao:1800,perfil:(s)=>s<300?15:0.9,canReconnect:()=>false});
  assert.deepStrictEqual(reconexoes,[],'resposta 200 a um Range não reconecta por lentidão');
}
// 7) Reconexões seguidas nunca saem com menos de 50 s entre elas (aquecimento + 30 s lento).
{
  const {reconexoes}=simula({duracao:7200,perfil:(s)=>s<25?20:0.5});
  for(let i=1;i<reconexoes.length;i++)assert.ok(reconexoes[i]-reconexoes[i-1]>=50,'mínimo de 50 s entre reconexões');
}
// 9) 3.4.2, Archive: começa a 120 MB/s; cada conexão nova volta a 20 MB/s por 2 min e cai para 0,3 MB/s.
//    Antes a espera subia até 15 min e o download passava a maior parte do tempo a 300 KB/s.
{
  const perfil=(s,con)=>con===0?(s<60?120:0.3):(s<120?20:0.3);
  const {reconexoes,w}=simula({duracao:2*3600,perfil});
  let lento=0,con=0,ini=0;for(let t=1;t<=2*3600;t++){if(reconexoes.includes(t)){con++;ini=t}if(perfil(t-ini,con)<1)lento++}
  assert.ok(lento<2*3600*0.3,'no máximo 30% do tempo abaixo de 1 MB/s (foi '+Math.round(lento/72)+'%)');
  assert.ok(w.cooldown<=2*60000,'a espera não sobe quando reconectar ajuda (está em '+w.cooldown/60000+' min)');
}
// 8) O downloader usa o vigia em todas as fontes (inclusive o Archive) e não cria um vigia novo a cada tentativa.
{
  const src=require('fs').readFileSync(require('path').join(__dirname,'..','downloader.js'),'utf8');
  assert.ok(!/isArchiveHost\(host\)\|\|isArchiveHost\(host0\)\)\{lowSince=0;return\}/.test(src),'o Archive não pode mais ficar fora da reconexão por lentidão');
  assert.ok(/options=\{slowWatch:createSlowWatch\(\),\.\.\.options\}/.test(src),'o vigia é criado uma vez por download, em withRetries');
}
console.log('test-velocidade-296: ok');
