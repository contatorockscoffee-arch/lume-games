// Tema (Escuro, Claro, Automático) e as cores de retro/tema.css para quem desenha por script (capas sem foto, Bartop).
// Carrega no <head>, antes do primeiro desenho: a tela já abre na cor certa.
(function(){
  const CHAVE='lume-tema-v1',OPCOES=[['escuro','Escuro'],['claro','Claro'],['auto','Automático']],sistema=matchMedia('(prefers-color-scheme:light)');
  let escolha='escuro';try{const v=localStorage.getItem(CHAVE);if(OPCOES.some(([id])=>id===v))escolha=v}catch{}
  function aplica(){
    const claro=escolha==='claro'||(escolha==='auto'&&sistema.matches);
    document.documentElement.classList.toggle('claro',claro);guardadas.clear();
    const m=document.querySelector('meta[name="theme-color"]');if(m)m.content=cor('carvao');
    window.desktop?.tema?.(escolha);                      // barra da janela e cor de fundo na próxima abertura (main.js)
  }
  function muda(novo){if(!OPCOES.some(([id])=>id===novo))return;escolha=novo;try{localStorage.setItem(CHAVE,novo)}catch{}aplica()}
  const guardadas=new Map();
  function cor(nome){
    if(!guardadas.has(nome))guardadas.set(nome,getComputedStyle(document.documentElement).getPropertyValue('--'+nome).trim());
    return guardadas.get(nome);
  }
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const soma=texto=>{let h=0;for(const c of String(texto))h=(h*31+c.charCodeAt(0))|0;return Math.abs(h)};
  const FORMAS=[
    (b,c)=>'<circle cx="210" cy="130" r="64" fill="'+b+'"/><path d="M0 330 90 230 180 320 300 190V400H0Z" fill="'+c+'" opacity=".85"/><path d="m80 70 34 44-34 60-34-60Z" fill="'+c+'"/>',
    (b,c)=>'<path d="M120 330 134 120h32l14 210Z" fill="'+c+'"/><path d="M134 120h32v-34h-32Z" fill="'+b+'"/><path d="M166 100 300 50v100Z" fill="'+b+'" opacity=".6"/><path d="M0 320q75-30 150 0t150 0v80H0Z" fill="'+b+'" opacity=".5"/>',
    (b,c)=>'<circle cx="150" cy="130" r="84" fill="'+b+'"/><path d="M110 400 142 190h16l32 210Z" fill="'+c+'"/><path d="M0 215h300v12H0Z" fill="'+c+'"/>'
  ];
  // Capa desenhada pelo Lume quando o jogo não tem foto: cor e forma saem do nome (a mesma sempre).
  const prontas=new Map();
  function capa(titulo,rodape){
    const chave=titulo+'|'+rodape;let url=prontas.get(chave);if(url)return url;
    const h=soma(titulo),n=h%5+1,linhas=[];let linha='';
    for(const palavra of String(titulo||'').split(/\s+/)){if((linha+' '+palavra).trim().length>17&&linha){linhas.push(linha);linha=palavra}else linha=(linha+' '+palavra).trim()}
    if(linha)linhas.push(linha);
    const nomes=linhas.slice(0,3).map(l=>l.length>19?l.slice(0,18)+'…':l);if(linhas.length>3)nomes[2]=nomes[2].replace(/.?$/,'…');
    const y=366-(nomes.length-1)*30;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><rect width="300" height="400" fill="'+cor('arte-'+n+'a')+'"/>'+
      FORMAS[h%3](cor('arte-'+n+'b'),cor('arte-'+n+'c'))+'<path d="M0 '+(y-52)+'H300V400H0Z" fill="'+cor('arte-'+n+'a')+'" opacity=".88"/>'+
      nomes.map((l,i)=>'<text x="22" y="'+(y-8+i*30)+'" fill="'+cor('arte-letra')+'" font-family="Segoe UI,sans-serif" font-size="25" font-weight="600">'+esc(l)+'</text>').join('')+
      (rodape?'<text x="22" y="388" fill="'+cor('arte-letra')+'" opacity=".75" font-family="Segoe UI,sans-serif" font-size="15">'+esc(rodape)+'</text>':'')+'</svg>';
    url='data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svg);
    if(prontas.size>3000)prontas.clear();
    prontas.set(chave,url);return url;
  }
  // O mesmo desenho sem o nome: são só 15, então o navegador abre cada um uma vez. Nas grades grandes o nome vai por cima, em texto.
  const desenhos=new Map();
  function desenho(titulo){
    const h=soma(titulo),n=h%5+1,k=n+'-'+h%3;
    if(!desenhos.has(k))desenhos.set(k,'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><rect width="300" height="400" fill="'+cor('arte-'+n+'a')+'"/>'+FORMAS[h%3](cor('arte-'+n+'b'),cor('arte-'+n+'c'))+'</svg>'));
    return desenhos.get(k);
  }
  sistema.addEventListener('change',aplica);aplica();
  window.lumeTema={OPCOES,muda,get escolha(){return escolha},get nome(){return OPCOES.find(([id])=>id===escolha)[1]},get claro(){return document.documentElement.classList.contains('claro')},cor,capa,desenho,tomDe:titulo=>cor('arte-'+(soma(titulo)%5+1)+'a')};
})();
