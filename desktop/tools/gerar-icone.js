// Desenha docs/visual/logo/lume-icone.svg em app/lume.png (512) e app/lume.ico (16 a 256), com o Edge/Chrome sem janela.
// Uso: node tools/gerar-icone.js
const fs=require('node:fs'),path=require('node:path');
const {abre}=require('../test/tela/navegador');
const raiz=path.join(__dirname,'..'),svg=fs.readFileSync(path.join(raiz,'..','docs','visual','logo','lume-icone.svg'),'utf8');
(async()=>{
  const n=await abre();
  try{
    const p=await n.pagina();
    const desenha=async(lado,png)=>Buffer.from(await p.js(`(async()=>{
      const i=new Image();i.src='data:image/svg+xml;base64,'+${JSON.stringify(Buffer.from(svg).toString('base64'))};i.width=i.height=${lado};await i.decode();
      const c=document.createElement('canvas');c.width=c.height=${lado};const x=c.getContext('2d');x.drawImage(i,0,0,${lado},${lado});
      if(${png})return c.toDataURL('image/png').split(',')[1];
      const d=x.getImageData(0,0,${lado},${lado}).data;let s='';for(let k=0;k<d.length;k+=8192)s+=String.fromCharCode(...d.subarray(k,k+8192));return btoa(s)})()`),'base64');
    fs.writeFileSync(path.join(raiz,'app','lume.png'),await desenha(512,true));
    const partes=[];
    for(const lado of [16,24,32,48,64,128,256]){
      if(lado===256){partes.push([lado,await desenha(lado,true)]);continue}
      // BMP de 32 bits de baixo para cima + máscara de 1 bit: o formato que todo Windows e o instalador leem
      const rgba=await desenha(lado,false),cab=Buffer.alloc(40),cor=Buffer.alloc(lado*lado*4),mascara=Buffer.alloc(Math.ceil(lado/32)*4*lado);
      cab.writeUInt32LE(40,0);cab.writeInt32LE(lado,4);cab.writeInt32LE(lado*2,8);cab.writeUInt16LE(1,12);cab.writeUInt16LE(32,14);cab.writeUInt32LE(cor.length+mascara.length,20);
      for(let y=0;y<lado;y++)for(let x=0;x<lado;x++){
        const o=(y*lado+x)*4,d=((lado-1-y)*lado+x)*4;
        cor[d]=rgba[o+2];cor[d+1]=rgba[o+1];cor[d+2]=rgba[o];cor[d+3]=rgba[o+3];
        if(!rgba[o+3])mascara[(lado-1-y)*Math.ceil(lado/32)*4+(x>>3)]|=128>>(x&7);
      }
      partes.push([lado,Buffer.concat([cab,cor,mascara])]);
    }
    const topo=Buffer.alloc(6+16*partes.length);topo.writeUInt16LE(1,2);topo.writeUInt16LE(partes.length,4);
    let lugar=topo.length;
    partes.forEach(([lado,dados],i)=>{const o=6+16*i;topo[o]=topo[o+1]=lado%256;topo.writeUInt16LE(1,o+4);topo.writeUInt16LE(32,o+6);topo.writeUInt32LE(dados.length,o+8);topo.writeUInt32LE(lugar,o+12);lugar+=dados.length});
    fs.writeFileSync(path.join(raiz,'app','lume.ico'),Buffer.concat([topo,...partes.map(x=>x[1])]));
    console.log('lume.png e lume.ico prontos');
  }finally{await n.fecha()}
  process.exit();
})();
