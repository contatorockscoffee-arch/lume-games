// 3.4.1: no filme e na série em tela cheia, a Cruz mostra os controles na tela e as setas nunca trocam de filme nem de episódio.
// Trocar de episódio só pelos botões "Episódio anterior / Próximo episódio"; trocar de filme, saindo dele.
const assert=require('assert'),fs=require('fs'),path=require('path');
const app=f=>fs.readFileSync(path.join(__dirname,'..','app',f),'utf8');
let falhas=0;const t=(nome,fn)=>{try{fn();console.log('ok  ',nome)}catch(e){falhas++;console.log('FALHOU',nome,'-',e.message)}};

let C=null;try{C=require('../app/tv-controles.js')}catch(e){console.log('FALHOU tv-controles.js não carrega -',e.message);falhas++}

t('setas: para cima e para baixo mudam o volume, para os lados voltam 10 s ou avançam 30 s; nenhuma troca de filme',()=>{
  assert.deepStrictEqual(C.acaoSeta('up'),{volume:1});
  assert.deepStrictEqual(C.acaoSeta('down'),{volume:-1});
  assert.deepStrictEqual(C.acaoSeta('left'),{pula:-10});
  assert.deepStrictEqual(C.acaoSeta('right'),{pula:30});
  for(const d of ['up','down','left','right'])assert.ok(!('episodio' in C.acaoSeta(d)),d);
});

function mundo(pausado=false){
  const log=[],timers=new Map();let n=0;
  const ctl=C.criaControles({mostra:on=>log.push('mostra:'+on),focaBotao:b=>log.push('foca:'+b),focaZap:()=>log.push('zap'),
    agenda:(fn,ms)=>{timers.set(++n,{fn,ms});return n},cancela:id=>timers.delete(id),pausado:()=>pausado.v??pausado});
  return {ctl,log,timers,corre:()=>{for(const [id,x] of [...timers]){timers.delete(id);x.fn()}}};
}
t('Cruz abre os controles com o foco em Pausar e eles somem sozinhos com o filme rodando',()=>{
  const m=mundo(false);m.ctl.abre();
  assert.deepStrictEqual(m.log,['mostra:true','foca:pausa']);assert.ok(m.ctl.aberto);assert.strictEqual(m.timers.size,1);
  m.corre();assert.ok(!m.ctl.aberto);assert.deepStrictEqual(m.log.slice(2),['mostra:false','zap']);
});
t('mexer nos botões adia o sumiço; apertar Cruz de novo não refoca nem duplica',()=>{
  const m=mundo(false);m.ctl.abre();m.ctl.mexeu();m.ctl.abre();
  assert.strictEqual(m.timers.size,1);assert.strictEqual(m.log.filter(x=>x==='foca:pausa').length,1);
});
t('pausado, os controles ficam na tela',()=>{
  const m=mundo(true);m.ctl.abre();assert.strictEqual(m.timers.size,0);assert.ok(m.ctl.aberto);
});
t('Bola com os controles abertos só fecha os controles; com eles fechados, deixa sair',()=>{
  const m=mundo(false);m.ctl.abre();assert.strictEqual(m.ctl.fecha(),true);assert.strictEqual(m.ctl.fecha(),false);
});

const tv=app('tv.js'),html=app('index.html');
t('tv.js: as setas do filme não chamam episodio() e PageUp/PageDown não trocam episódio',()=>{
  const zap=tv.slice(tv.indexOf("el.filmeZap.addEventListener('lume-zapper'"),tv.indexOf("el.filme.addEventListener('mousemove'"));
  assert.ok(zap.length>0,'trecho das setas do filme');
  assert.ok(!/episodio\(/.test(zap),'as setas não trocam de episódio');
  assert.ok(!/PageUp|PageDown/.test(zap),'PageUp/PageDown não trocam de episódio');
  assert.ok(/el\.filmeZap\.addEventListener\('click',\(\)=>ctl\.abre\(\)\)/.test(zap),'Cruz mostra os controles');
  assert.ok(/\[data-close\]/.test(zap)&&/,true\);/.test(zap),'Bola fecha primeiro os controles');
});
t('index.html: botões do filme alcançáveis pelo controle e tv-controles.js antes de tv.js',()=>{
  const botoes=html.match(/<button[^>]*data-filme=[^>]*>/g)||[];assert.strictEqual(botoes.length,5);
  for(const b of botoes){assert.ok(/focusable/.test(b),b);assert.ok(!/tabindex="-1"/.test(b),b)}
  const a=html.indexOf('src="tv-controles.js"'),b=html.indexOf('src="tv.js"');assert.ok(a>0&&a<b,'ordem dos scripts');
  assert.ok(/Cruz mostra os controles/.test(html));assert.ok(/Próximo episódio/.test(html));
});

if(falhas){console.log(falhas+' falha(s)');process.exit(1)}console.log('tudo certo');
