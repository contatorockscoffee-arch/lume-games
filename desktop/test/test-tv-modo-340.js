// 3.4.0 — Modo TV: a aba TV ocupa o Lume inteiro, como o modo emulação.
// Confere: entrar/sair do modo (classe no body e tela cheia da janela), a aba para onde Bola/"Sair da TV" voltam,
// L1/R1 trocando entre TV ao vivo, Filmes e Séries, e a tela cheia do processo principal que não cai ao fechar um vídeo
// dentro do modo. Sem lista nenhuma: só objetos de mentira.
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const APP=path.join(__dirname,'..','app');
let falhas=0;
function caso(nome,fn){try{fn();console.log('ok   '+nome)}catch(e){falhas++;console.log('FALHOU '+nome+': '+(e.message||e))}}

const {proximaSecao,criaModoTv}=require(path.join(APP,'tv-modo.js'));
const {telaCheiaTv}=require(path.join(__dirname,'..','tv.js'));

// ---- body e janela de mentira
const corpo=()=>{const c=new Set();return {classList:{add:x=>c.add(x),remove:x=>c.delete(x),contains:x=>c.has(x)}}};
const janela=(cheia=false)=>{const w={cheia,mudou:0,isDestroyed:()=>false,isFullScreen:()=>w.cheia,setFullScreen:v=>{if(w.cheia!==v)w.mudou++;w.cheia=v}};return w};

caso('entrar na aba TV liga o modo e pede tela cheia; sair desliga',()=>{
  const body=corpo(),pedidos=[];
  const m=criaModoTv({body,telaCheia:p=>pedidos.push(p)});
  m.muda('loja','jogos');
  assert.ok(!body.classList.contains('tv-mode'));assert.strictEqual(pedidos.length,0,'fora da TV não pede nada');
  m.muda('tv','loja');
  assert.ok(m.ativo&&body.classList.contains('tv-mode'),'a classe tv-mode esconde a barra de abas e o rodapé');
  assert.deepStrictEqual(pedidos,[{quem:'modo',on:true}]);
  m.muda('tv','tv');
  assert.strictEqual(pedidos.length,1,'ficar na TV não pede de novo');
  assert.strictEqual(m.volta,'loja','Bola volta para a aba de onde veio');
  m.muda('emuladores','tv');
  assert.ok(!m.ativo&&!body.classList.contains('tv-mode'));
  assert.deepStrictEqual(pedidos[1],{quem:'modo',on:false});
});
caso('sem aba anterior, volta para Jogos',()=>{
  const m=criaModoTv({body:corpo(),telaCheia:()=>{}});
  m.muda('tv','');assert.strictEqual(m.volta,'jogos');
});

caso('L1/R1 trocam entre TV ao vivo, Filmes e Séries (só as que a lista tem)',()=>{
  const todas=['aoVivo','filmes','series'];
  assert.strictEqual(proximaSecao('aoVivo',todas,1),'filmes');
  assert.strictEqual(proximaSecao('filmes',todas,1),'series');
  assert.strictEqual(proximaSecao('series',todas,1),'aoVivo','R1 na última volta para a primeira');
  assert.strictEqual(proximaSecao('aoVivo',todas,-1),'series','L1 na primeira vai para a última');
  assert.strictEqual(proximaSecao('',todas,1),'aoVivo','na tela inicial R1 abre a primeira');
  assert.strictEqual(proximaSecao('',todas,-1),'series','na tela inicial L1 abre a última');
  assert.strictEqual(proximaSecao('aoVivo',['aoVivo','series'],1),'series','pula a seção que a lista não tem');
  assert.strictEqual(proximaSecao('aoVivo',['aoVivo'],1),'','só TV ao vivo: não tem para onde ir');
  assert.strictEqual(proximaSecao('',[],1),'');
});

caso('tela cheia: fechar o vídeo dentro do modo TV não tira a tela cheia',()=>{
  const w=janela(false),tc=telaCheiaTv(()=>w);
  tc({quem:'modo',on:true});assert.ok(w.cheia,'o modo TV põe a janela em tela cheia');
  tc(true);tc(false);                                  // canal aberto e fechado (vídeo, como na 3.2.0)
  assert.ok(w.cheia,'continua em tela cheia depois de fechar o canal');
  tc({quem:'video',on:true});tc({quem:'video',on:false});
  assert.ok(w.cheia,'continua em tela cheia depois de fechar o filme');
  tc({quem:'modo',on:false});assert.ok(!w.cheia,'saindo da TV a janela volta como estava');
});
caso('tela cheia: quem já estava no Big Picture continua em tela cheia ao sair da TV',()=>{
  const w=janela(true),tc=telaCheiaTv(()=>w);
  tc({quem:'modo',on:true});tc({quem:'modo',on:false});
  assert.ok(w.cheia);assert.strictEqual(w.mudou,0,'não pisca a janela');
});
caso('tela cheia: vídeo fora do modo TV funciona como antes',()=>{
  const w=janela(false),tc=telaCheiaTv(()=>w);
  tc(true);assert.ok(w.cheia);tc(false);assert.ok(!w.cheia);
  tc(false);assert.ok(!w.cheia,'desligar duas vezes não faz nada');
});

// ---- as peças estão ligadas na tela
const ler=f=>fs.readFileSync(path.join(APP,f),'utf8');
caso('a tela carrega tv-modo.js antes de tv.js e nav.js, e tem o botão Sair da TV',()=>{
  const html=ler('index.html'),a=html.indexOf('src="tv-modo.js"'),b=html.indexOf('src="tv.js"'),c=html.indexOf('src="nav.js"');
  assert.ok(a>0&&a<b&&a<c,'ordem dos scripts');
  assert.ok(/id="tvSairBtn"/.test(html));
});
caso('nav.js liga o modo a cada troca e L1/R1 na TV trocam de seção',()=>{
  const nav=ler('nav.js');
  assert.ok(/modoTv\?\.muda\(view,previous\)/.test(nav));
  assert.ok(/current==='tv'\)\{[^\n]*lumeTv\?\.troca\(direction\)/.test(nav));
  assert.ok(/saiTv/.test(nav));
});
caso('Bola no início da lista sai da TV para a aba de antes',()=>{
  assert.ok(/view==='tv'\)\{if\(!window\.lumeTv\?\.back\(\)\)nav\(\)\.saiTv\(\);return true\}/.test(ler('shell.js')));
});
caso('tv.css esconde a barra de abas e o rodapé no modo TV',()=>{
  const css=ler('tv.css');
  assert.ok(css.includes('.tv-mode>:is(.topbar,footer,.subnav){display:none!important}'));
  assert.ok(/\.tv-mode \.tv-page\{position:fixed;inset:0/.test(css));
});

if(falhas){console.log('\n'+falhas+' falha(s)');process.exit(1)}
console.log('\ntest-tv-modo-340: tudo certo');
