// Roda dentro da página e devolve o que está errado nela: coisa por cima de coisa, texto cortado, contorno de foco cortado,
// letra pequena, pouco contraste, página mais larga que a janela. O centro dos botões fica com docs/visual/conferir-centro.js.
function olhar(){
  const ruins=[],nota=(tipo,onde,extra)=>ruins.push({tipo,onde,extra});
  const janela=[...document.querySelectorAll('dialog[open]')].pop(),osk=document.querySelector('#osk:not([hidden])'),portao=document.body.classList.contains('gate-on')&&document.querySelector('#loginGate');
  const raiz=osk||janela||portao||document.body;
  const nome=e=>(e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+String(e.className?.baseVal??e.className).split(' ').slice(0,2).join('.'))+' "'+(e.textContent||e.value||'').trim().replace(/\s+/g,' ').slice(0,28)+'"';
  // Parte do elemento que aparece mesmo, descontando o que os pais cortam
  function aparece(e,r=e.getBoundingClientRect()){
    let [x0,y0,x1,y1]=[r.left,r.top,r.right,r.bottom];
    for(let p=e.parentElement,fixo=getComputedStyle(e).position==='fixed';p&&p!==document.body&&!fixo;p=p.parentElement){
      const s=getComputedStyle(p);
      if(s.overflowX!=='visible'||s.overflowY!=='visible'){const b=p.getBoundingClientRect();x0=Math.max(x0,b.left);x1=Math.min(x1,b.right);y0=Math.max(y0,b.top);y1=Math.min(y1,b.bottom)}
      if(s.position==='fixed')fixo=true;
    }
    x0=Math.max(x0,0);y0=Math.max(y0,0);x1=Math.min(x1,document.documentElement.clientWidth);y1=Math.min(y1,innerHeight);
    return x1-x0>1&&y1-y0>1?{x0,y0,x1,y1}:null;
  }
  const visivel=e=>e.checkVisibility({opacityProperty:true,visibilityProperty:true})&&!e.closest('[aria-hidden=true],[data-sem-conferir]');
  // ---------- peças: botões, campos e textos soltos
  const pecas=[];
  for(const e of raiz.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex="0"]'))if(e.type!=='hidden'&&visivel(e)){const r=aparece(e);if(r)pecas.push({e,r,acao:true})}
  const it=document.createTreeWalker(raiz,NodeFilter.SHOW_TEXT);
  for(let n;n=it.nextNode();){
    const p=n.parentElement;if(!n.data.trim()||!p||['SCRIPT','STYLE','OPTION','TITLE'].includes(p.tagName)||p.closest('svg')||!visivel(p))continue;
    const g=document.createRange();g.selectNodeContents(n);const b=g.getBoundingClientRect();if(!b.width)continue;
    const bl=p.getBoundingClientRect(),corta=getComputedStyle(p).overflowX!=='visible';const r=aparece(p,corta?{left:Math.max(b.left,bl.left),right:Math.min(b.right,bl.right),top:Math.max(b.top,bl.top),bottom:Math.min(b.bottom,bl.bottom)}:b);if(r)pecas.push({e:p,r,texto:true,n});
    const s=getComputedStyle(p);
    if(parseFloat(s.fontSize)<12)nota('letra pequena',nome(p),s.fontSize);
    // cortado sem reticências
    let c=p;while(c&&c!==raiz&&getComputedStyle(c).display==='inline')c=c.parentElement;
    if(c&&c!==document.body){const cs=getComputedStyle(c);
      if(cs.overflowX==='hidden'&&c.scrollWidth>c.clientWidth+1&&cs.textOverflow!=='ellipsis'&&cs.webkitLineClamp==='none')nota('texto cortado de lado',nome(c),c.scrollWidth-c.clientWidth);
      if(cs.overflowY==='hidden'&&c.scrollHeight>c.clientHeight+3&&cs.webkitLineClamp==='none'&&cs.textOverflow!=='ellipsis')nota('texto cortado em cima ou embaixo',nome(c),c.scrollHeight-c.clientHeight)}
  }
  // ---------- uma por cima da outra
  const camada=e=>{for(let p=e;p&&p!==document.documentElement;p=p.parentElement){const s=getComputedStyle(p);if(s.position==='fixed'||s.position==='sticky'||p.matches('.adm-pop,.emoji-picker'))return p}return null};
  for(const p of pecas)p.camada=camada(p.e);
  pecas.sort((a,b)=>a.r.y0-b.r.y0);
  for(let i=0;i<pecas.length;i++)for(let k=i+1;k<pecas.length&&pecas[k].r.y0<pecas[i].r.y1-1;k++){
    const a=pecas[i],b=pecas[k];
    if(a.e===b.e||a.e.contains(b.e)||b.e.contains(a.e)||a.camada!==b.camada)continue;
    const larg=Math.min(a.r.x1,b.r.x1)-Math.max(a.r.x0,b.r.x0),alt=Math.min(a.r.y1,b.r.y1)-Math.max(a.r.y0,b.r.y0);
    if(larg<=1.5||alt<=(a.texto&&b.texto?5:a.texto||b.texto?3:1.5))continue;
    if(a.e.closest('.estante')&&b.e.closest('.estante'))continue;
    if(a.e.matches('[data-fundo]')||b.e.matches('[data-fundo]'))continue;          // botão invisível do tamanho da tela (TV em tela cheia): fica por baixo de tudo de propósito
    // selo e estrela ficam sobre a capa de propósito; um selo em cima do outro, não
    nota('por cima',nome(a.e)+'  ×  '+nome(b.e),Math.round(larg)+'x'+Math.round(alt));
  }
  // ---------- o clique chega no botão?
  for(const {e,r} of pecas.filter(p=>p.acao)){
    if(e.disabled||r.x1-r.x0<8||r.y1-r.y0<8||e.matches('[data-fundo]'))continue;
    const t=document.elementFromPoint((r.x0+r.x1)/2,(r.y0+r.y1)/2);
    if(t&&!e.contains(t)&&!t.contains(e)&&![...(e.labels||[])].some(l=>l.contains(t))&&!(camada(t)&&camada(t)!==camada(e)&&!janela))nota('clique não chega',nome(e),'coberto por '+nome(t));
  }
  // ---------- contorno do foco (3 px + folga de 3 px) cortado por quem está em volta
  for(const {e} of pecas.filter(p=>p.acao)){
    if(e.disabled||e.tabIndex<0&&!e.matches('.focusable')||e.matches('.estante,[data-fundo]'))continue;   // na estante o foco é o contorno da capa do meio
    const b=e.getBoundingClientRect(),fs=getComputedStyle(e);
    for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){
      const s=getComputedStyle(p);if(s.overflowX==='visible'&&s.overflowY==='visible'){if(s.position==='fixed')break;continue}
      const c=p.getBoundingClientRect(),rolaX=/auto|scroll/.test(s.overflowX)&&p.scrollWidth>p.clientWidth+1,rolaY=/auto|scroll/.test(s.overflowY)&&p.scrollHeight>p.clientHeight+1;
      const recuo=Math.max(3,Number(e.dataset.contorno)||3)+(parseFloat(fs.outlineOffset)<0?-6:0);
      if(recuo<=0)break;
      const lado=b.left-c.left<recuo&&!(rolaX&&p.scrollLeft>0)||c.right-b.right<recuo&&!(rolaX&&p.scrollLeft+p.clientWidth<p.scrollWidth-1)&&!(rolaX);
      const alto=b.top-c.top<recuo&&!(rolaY&&p.scrollTop>0)||c.bottom-b.bottom<recuo&&!(rolaY);
      if((lado||alto)&&!e.matches('.media-card')){nota('contorno do foco cortado',nome(e),'por '+nome(p).split(' "')[0]+(lado?' lado':'')+(alto?' altura':''));break}
      break;
    }
  }
  // ---------- contraste
  const cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true});cv.canvas.width=cv.canvas.height=1;
  const lida=new Map(),cor=c=>{if(!lida.has(c)){cv.clearRect(0,0,1,1);cv.fillStyle=c;cv.fillRect(0,0,1,1);const d=cv.getImageData(0,0,1,1).data;lida.set(c,[d[0],d[1],d[2],d[3]/255])}return lida.get(c)};
  const sobre=(f,b)=>[0,1,2].map(i=>f[i]*f[3]+b[i]*(1-f[3])).concat(1);
  const lum=c=>{const l=c.slice(0,3).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*l[0]+.7152*l[1]+.0722*l[2]};
  for(const {e,r} of pecas.filter(p=>p.texto)){
    if(e.closest('button:disabled,:disabled,.disabled,[aria-disabled=true]'))continue;
    const pilha=[];let p=e,imagem=false,op=1;
    for(;p;p=p.parentElement){const s=getComputedStyle(p),c=cor(s.backgroundColor);op*=parseFloat(s.opacity);if(s.backgroundImage!=='none'&&!/console-card/.test(p.className))imagem=true;if(c[3]>0)pilha.push(c);if(c[3]===1)break}
    if(e.closest('.nav-link.active')&&!e.matches('.nav-badge'))pilha.unshift(cor(getComputedStyle(document.documentElement).getPropertyValue('--brasa').trim()));
    if(imagem)continue;
    let fundo=pilha.length&&pilha[pilha.length-1][3]===1?pilha.pop():cor(getComputedStyle(document.documentElement).backgroundColor);
    while(pilha.length)fundo=sobre(pilha.pop(),fundo);
    const s=getComputedStyle(e),l=cor(s.color),letra=sobre([l[0],l[1],l[2],l[3]*op],fundo),a=lum(letra),b=lum(fundo),k=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const grande=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.6&&Number(s.fontWeight)>=600);
    if(k<(grande?3:4.5)-.02)nota('pouco contraste',nome(e),k.toFixed(2));
  }
  const d=document.documentElement;if(d.scrollWidth>d.clientWidth+1)nota('página mais larga que a janela','html',d.scrollWidth-d.clientWidth);
  if(janela&&janela.scrollWidth>janela.clientWidth+1)nota('janela com rolagem de lado',nome(janela).split(' "')[0],janela.scrollWidth-janela.clientWidth);
  const seletor='button,[role=button],summary,.ph-text,.pb,.nav-badge,.emu-set-tag,.rp-card-icon,.mod-tag,.mod-state,.oc-badge,.card-type,.card-transfer,.avatar-round,.dialog-close,a.ghost-button,a.primary-button';
  // nome cortado com reticências não entra na conta do conferidor: nesses, mede a caixa das duas linhas
  const cortados=[...raiz.querySelectorAll('[data-bloco]')].filter(e=>[...e.querySelectorAll('strong,small')].some(x=>x.scrollWidth>x.clientWidth));
  for(const e of cortados){const x=e.querySelector('.person-text,.conv-text');if(!x)continue;e.dataset.semCentro='';const a=e.getBoundingClientRect(),b=x.getBoundingClientRect(),dy=b.top+b.height/2-a.top-a.height/2;if(Math.abs(dy)>1)nota('fora do centro',nome(e),'caixa altura '+dy.toFixed(1))}
  const c=conferirCentro({limite:1,raiz,seletor});for(const e of cortados)delete e.dataset.semCentro;for(const x of c.ruins)nota('fora do centro',x.onde,x.parte+' '+(x.altura!==undefined?'altura '+x.altura:'largura '+x.largura));
  return {pecas:pecas.length,centro:c.vistos,ruins};
}
