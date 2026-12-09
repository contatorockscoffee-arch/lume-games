// 2.9.10: aba "Conectar Bartop" — a tela, o som e o controle do Bartop dentro do Lume (bartop.js no processo principal).
(function(){
  if(!window.desktop?.btProcurar)return;
  const q=s=>document.querySelector(s),d=window.desktop;
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const lista=q('#btLista'),caixa=q('#btSessao'),palco=q('#btPalco'),tela=q('#btTela'),msg=q('#btMsg'),ctx=tela.getContext('2d',{alpha:false});
  let achados=[],ativo=null,naAba=false,comecou=false,cheia=false,procurando=false;
  const situacao=(s,t)=>{const e=q('#btStatus');e.dataset.state=s;e.querySelector('em').textContent=t};
  const recado=t=>{msg.hidden=!t;q('#btTexto').textContent=t};

  async function procura(){
    if(procurando)return;procurando=true;q('#btProcurar').disabled=true;situacao('busy','Procurando o Bartop na rede…');
    const host=q('#btHost').value.trim(),r=await d.btProcurar({host});
    procurando=false;q('#btProcurar').disabled=false;
    if(!r.ok){achados=[];situacao('erro',r.erro)}
    else{achados=r.lista;situacao(achados.length?'ok':'erro',achados.length?'Bartop encontrado.':'Nenhum Bartop respondeu.')}
    desenha();
  }
  function desenha(){
    lista.innerHTML=achados.map((b,i)=>'<article class="rp-card"><div class="rp-card-icon">BAR</div><div class="rp-card-body"><strong>Bartop</strong><span class="rp-meta"><i class="rp-dot ligado"></i>Ligado · '+esc(b.host)+(b.versao?' · versão '+esc(b.versao):'')+(b.autorizado?' · <b>autorizado</b>':'')+'</span><small>'+
      (b.autorizado?'Pronto para conectar.':'Primeira vez: o Bartop vai pedir a sua confirmação na TV. Fique perto dele, com o controle.')+'</small></div><div class="rp-card-actions"><button type="button" class="primary-button" data-bt="'+i+'">'+(b.autorizado?'▶ Conectar':'Autorizar este computador')+'</button></div></article>').join('')||
      '<div class="ftp-state"><span>Nenhum Bartop na lista.</span><small>Ligue o Bartop, confira se os dois estão na mesma rede e se o Acesso remoto está ligado nas Configurações dele. O Bartop precisa da versão 1.1.0 ou mais nova.</small></div>';
  }
  lista.addEventListener('click',e=>{const b=e.target.closest('[data-bt]'),a=b&&achados[Number(b.dataset.bt)];if(a)a.autorizado?conecta(a):autoriza(a)});

  function abre(b,texto){ativo={b,viva:false};controla(true);document.body.classList.add('bt-on');caixa.hidden=false;lista.hidden=true;q('#btBarra').hidden=true;tela.hidden=true;q('#btCodigo').hidden=true;recado(texto);window.scrollTo({top:0});ajusta()}
  function fecha(aviso){
    const tinha=ativo;ativo=null;controla(false);document.body.classList.remove('bt-on');solta();somPara();caixa.hidden=true;lista.hidden=false;q('#btBarra').hidden=false;if(cheia)telaCheia(false);
    d.btFechar();if(aviso)showToast(aviso,true);if(tinha&&naAba)procura();
  }
  async function autoriza(b){
    abre(b,'Falando com o Bartop…');const eu=ativo,r=await d.btAutorizar(b);if(ativo!==eu)return;
    if(!r.ok)return fecha(r.erro);
    b.autorizado=true;b.id=r.id;conecta(b);
  }
  d.onBtCodigo(c=>{if(!ativo)return;recado('Na TV, confira se o código é este e escolha Autorizar:');const e=q('#btCodigo');e.hidden=false;e.textContent=c.slice(0,3)+' '+c.slice(3)});
  // Caiu no meio (o Lume do Bartop reabre sozinho às vezes): tenta de novo por 40 segundos.
  async function conecta(b,ate=0){
    if(!ate)abre(b,'Conectando…');const eu=ativo;
    for(;;){
      const r=await d.btConectar(b);if(ativo!==eu)return;
      if(r.ok){eu.viva=true;recado('Esperando a imagem…');q('#btCodigo').hidden=true;tela.focus();return}
      if(r.tipo==='autorizar'){b.autorizado=false;return fecha(r.erro)}
      if(Date.now()>ate)return fecha(r.erro);
      await new Promise(x=>setTimeout(x,1500));if(ativo!==eu)return;
    }
  }
  d.onBtFim(()=>{if(!ativo)return;ativo.viva=false;solta();somPara();recado('A conexão caiu. Tentando de novo…');conecta(ativo.b,Date.now()+40000)});

  // ---------- imagem: só o quadro mais novo é aberto; o que chegou enquanto isso se perde
  let proximo=null,abrindo=false;
  d.onBtVideo(v=>{proximo=v;if(!abrindo)mostra()});
  async function mostra(){
    abrindo=true;
    while(proximo){
      const v=proximo;proximo=null;let img;
      try{img=await createImageBitmap(new Blob([v.jpeg],{type:'image/jpeg'}))}catch{continue}
      if(ativo){
        // O jogo chega pequeno: a tela daqui tem a resolução da janela, para a ampliação sair nítida.
        const L=Math.max(v.W,Math.round(palco.clientWidth*devicePixelRatio)),k=L/v.W,A=Math.round(v.H*k);
        if(tela.width!==L||tela.height!==A){tela.width=L;tela.height=A;tela.style.aspectRatio=v.W+'/'+v.H;ajusta()}
        if(v.x>0||v.y>0){ctx.fillStyle=window.lumeTema.cor('palco');ctx.fillRect(0,0,L,A)}
        ctx.imageSmoothingEnabled=v.suave||v.w<=img.width;ctx.drawImage(img,Math.round(v.x*k),Math.round(v.y*k),Math.round(v.w*k),Math.round(v.h*k));
        if(tela.hidden||!msg.hidden){tela.hidden=false;recado('');ajusta()}
        ativo.quadros=(ativo.quadros||0)+1;
      }
      img.close();
    }
    abrindo=false;
  }
  function ajusta(){
    if(!ativo)return;
    const topo=palco.getBoundingClientRect().top+scrollY;palco.style.height=Math.max(240,innerHeight-topo-(cheia?0:24))+'px';
    const r=tela.width/tela.height||16/9,l=Math.min(palco.clientWidth,palco.clientHeight*r);tela.style.width=Math.floor(l)+'px';tela.style.height=Math.floor(l/r)+'px';
  }
  addEventListener('resize',ajusta);

  // ---------- som: fila curta (uns 60 ms); se atrasar mais de 0,25 s, pula para o presente
  let ac=null,hora=0,mudo=false;
  function somPara(){ac?.close();ac=null}
  d.onBtSom(({hz,pcm})=>{
    if(!ativo||mudo)return;
    if(!ac){ac=new AudioContext({latencyHint:'interactive'});hora=0}
    const n=pcm.byteLength>>2;if(!n)return;
    const v=new DataView(pcm.buffer,pcm.byteOffset,n*4),b=ac.createBuffer(2,n,hz),e=b.getChannelData(0),f=b.getChannelData(1);
    for(let i=0;i<n;i++){e[i]=v.getInt16(i*4,true)/32768;f[i]=v.getInt16(i*4+2,true)/32768}
    if(hora<ac.currentTime+.005)hora=ac.currentTime+.06;else if(hora>ac.currentTime+.25)return;
    const s=ac.createBufferSource();s.buffer=b;s.connect(ac.destination);s.start(hora);hora+=n/hz;
  });

  // ---------- controle e teclado (mesmas teclas do teclado ligado no Bartop)
  const B={l3:2,r3:4,options:8,cima:16,direita:32,baixo:64,esquerda:128,l2:256,r2:512,l1:1024,r1:2048,triangulo:4096,bola:8192,cruz:16384,quadrado:32768,touch:0x100000};
  const TECLAS={ArrowUp:B.cima,ArrowDown:B.baixo,ArrowLeft:B.esquerda,ArrowRight:B.direita,Enter:B.cruz,KeyZ:B.cruz,Escape:B.bola,KeyX:B.bola,KeyA:B.quadrado,KeyS:B.triangulo,KeyQ:B.l1,KeyW:B.r1,Digit1:B.l2,Digit2:B.r2,Tab:B.options,F1:B.touch,F2:B.l3|B.r3};
  const PAD=[B.cruz,B.bola,B.quadrado,B.triangulo,B.l1,B.r1,B.l2,B.r2,B.touch,B.options,B.l3,B.r3,B.cima,B.baixo,B.esquerda,B.direita];
  const apertadas=new Set();
  const manda=()=>Boolean(ativo?.viva&&naAba&&document.hasFocus()&&!document.querySelector('dialog[open]'));
  function solta(){apertadas.clear();d.btControle({botoes:0,eixos:[128,128,128,128]})}
  function tecla(e){
    if(!manda()||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.code==='F11'){if(e.type==='keydown'&&!e.repeat)telaCheia(!cheia)}
    else if(!(e.code in TECLAS))return;
    else if(e.type==='keydown')apertadas.add(e.code);else apertadas.delete(e.code);
    e.preventDefault();e.stopImmediatePropagation();estado();
  }
  addEventListener('keydown',tecla,true);addEventListener('keyup',tecla,true);addEventListener('blur',()=>{if(ativo)solta()});
  function estado(){
    let botoes=0;const eixos=[0,0,0,0];
    for(const c of apertadas)botoes|=TECLAS[c];
    for(const p of navigator.getGamepads?.()||[]){
      if(!p?.connected)continue;
      PAD.forEach((m,i)=>{const b=p.buttons[i];if(b&&(b.pressed||b.value>.3))botoes|=m});
      for(let i=0;i<4;i++)if(Math.abs(p.axes[i]||0)>Math.max(.12,Math.abs(eixos[i])))eixos[i]=p.axes[i];
    }
    d.btControle({botoes:botoes>>>0,eixos:eixos.map(v=>v?Math.max(0,Math.min(255,Math.round(127.5+v*127.5))):128)});
  }
  let ritmo=0;                                              // 125 vezes por segundo, só com a sessão aberta
  const controla=on=>{clearInterval(ritmo);ritmo=on?setInterval(()=>{if(manda())estado()},8):0};

  async function telaCheia(on){cheia=on;document.body.classList.toggle('rp-full',on);q('#btCheia').textContent=on?'Sair da tela cheia':'Tela cheia';await d.rpFullscreen(on);setTimeout(ajusta,250);setTimeout(ajusta,700)}
  q('#btParar').addEventListener('click',()=>fecha());
  q('#btCheia').addEventListener('click',e=>{e.currentTarget.blur();telaCheia(!cheia)});
  q('#btMudo').addEventListener('click',e=>{mudo=!mudo;if(mudo)somPara();e.currentTarget.textContent=mudo?'Ligar o som':'Tirar o som';e.currentTarget.blur()});
  q('#btBarra').addEventListener('submit',e=>{e.preventDefault();procura()});
  window.lumeBartop={visible(on){if(naAba&&!on&&ativo)fecha();naAba=on;if(on){if(!comecou){comecou=true;desenha()}if(!ativo)procura()}},get controla(){return manda()},get ativo(){return ativo}};
})();
