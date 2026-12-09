// Confere se letra e ícone estão no centro do botão. Roda dentro da página (console, CDP ou Electron) e devolve a lista
// do que passou de `limite` px. Altura: centro da letra maiúscula (o que o olho usa), não da caixa do texto.
// Largura: só quando o botão tem um conteúdo só, ou quando os conteúdos estão agrupados no centro.
// data-bloco: linhas empilhadas, confere a altura do conjunto. data-esquerda: linha de lista, texto à esquerda de propósito.
function conferirCentro({limite=1,raiz=document,seletor='button,[role=button],.botao,.dicas b,.marca-sel,.estrela,.linha,.item'}={}){
  const cv=document.createElement('canvas').getContext('2d'),ruins=[];let vistos=0;
  const escala=e=>{const r=e.getBoundingClientRect();return e.offsetWidth?r.width/e.offsetWidth:1};
  for(const e of raiz.querySelectorAll(seletor)){
    const b=e.getBoundingClientRect(),st=getComputedStyle(e);if(!b.width||!b.height||st.visibility==='hidden'||e.matches('[data-sem-centro]')||e.querySelector('img,.arte'))continue;
    const k=escala(e),cx=b.left+b.width/2,cy=b.top+b.height/2,partes=[];
    const it=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let n;n=it.nextNode();){if(!n.data.trim())continue;const p=n.parentElement,ps=getComputedStyle(p);if(ps.visibility==='hidden')continue;
      const g=document.createRange();g.selectNodeContents(n);const rs=[...g.getClientRects()].filter(r=>r.width);if(rs.length!==1)continue;const r=rs[0];
      cv.font=`${ps.fontWeight} ${ps.fontSize} ${ps.fontFamily}`;const m=cv.measureText('H'),base=r.top+(r.height/k-(m.fontBoundingBoxAscent+m.fontBoundingBoxDescent))/2*k+m.fontBoundingBoxAscent*k;
      partes.push({tipo:'letra "'+n.data.trim().slice(0,20)+'"',x0:r.left,x1:r.right,y:base-m.actualBoundingBoxAscent*k/2,h:m.actualBoundingBoxAscent*k/2})}
    for(const v of e.querySelectorAll('svg')){let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of v.querySelectorAll('path,circle,rect,line,polyline,polygon')){const r=p.getBBox(),t=p.getScreenCTM();for(const[x,y]of[[r.x,r.y],[r.x+r.width,r.y+r.height]]){const q=new DOMPoint(x,y).matrixTransform(t);x0=Math.min(x0,q.x);x1=Math.max(x1,q.x);y0=Math.min(y0,q.y);y1=Math.max(y1,q.y)}}
      const s=v.getBoundingClientRect();partes.push({tipo:'ícone',x0,x1,y:(y0+y1)/2,caixa:(x0+x1)/2-(s.left+s.width/2)})}
    if(!partes.length)continue;vistos++;const bloco=e.matches('[data-bloco]');if(bloco){const y=(Math.min(...partes.map(p=>p.y-(p.h||0)))+Math.max(...partes.map(p=>p.y+(p.h||0))))/2;partes.forEach(p=>p.y=y)}
    const nome=(e.id?'#'+e.id:'.'+String(e.className||e.tagName).split(' ')[0])+' '+(e.textContent.trim().slice(0,24)||'(ícone)');
    for(const p of partes){const d=(p.y-cy)/k;if(Math.abs(d)>limite)ruins.push({onde:nome,parte:p.tipo,altura:+d.toFixed(1)});if(p.caixa&&Math.abs(p.caixa/k)>limite)ruins.push({onde:nome,parte:'ícone dentro da caixa dele',largura:+(p.caixa/k).toFixed(1)})}
    const dx=((Math.min(...partes.map(p=>p.x0))+Math.max(...partes.map(p=>p.x1)))/2-cx)/k;if(partes.length===1&&!bloco&&!e.matches('.linha,.item,[data-esquerda]')&&Math.abs(dx)>limite)ruins.push({onde:nome,parte:partes[0].tipo,largura:+dx.toFixed(1)});
  }
  return{vistos,ruins};
}
if(typeof module!=='undefined')module.exports=conferirCentro;
