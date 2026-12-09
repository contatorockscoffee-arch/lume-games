// Sons do menu do Lume, feitos por conta (nada copiado). Uso: node docs/visual/sons/gerar.mjs
// 48 kHz, 16 bits, mono: servem no Desktop, no PS4 e no Bartop. Começam e terminam em zero, sem estalo.
// 9/12/2026, pedido do dono: em vez de "tum" seco, um "vum" curto e aveludado, que sobe e desce devagar (fade in e fade out),
// como o zumbido de um sabre de luz passando, só que mais curto e macio. Cada som é um zumbido grave com dois tons quase iguais
// (o leve batimento entre eles dá o "vum"), um sopro de ar filtrado que acompanha a curva e um filtro que tira o brilho áspero.
// Depois de mudar aqui: copie os .wav para desktop/app/retro/sons/ e para ps4/assets/audio/menu-<nome>.wav (o teste do Bartop confere).
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const R=48000,pasta=path.dirname(fileURLToPath(import.meta.url)),PI2=Math.PI*2;

// curva de volume: sobe em "sobe" segundos e desce em "desce" segundos, as duas em forma de cosseno (sem quina)
const curva=(t,dur,sobe,desce)=>{if(t<0||t>dur)return 0;const a=t<sobe?.5-.5*Math.cos(Math.PI*t/sobe):1,d=t>dur-desce?.5+.5*Math.cos(Math.PI*(t-(dur-desce))/desce):1;return a*d};
// altura do tom no tempo: passa por f0 -> fm (no meio) -> f1, sem degrau
const glide=(t,dur,f0,fm,f1)=>{const x=Math.min(1,Math.max(0,t/dur));return x<.5?f0+(fm-f0)*(.5-.5*Math.cos(Math.PI*x*2)):fm+(f1-fm)*(.5-.5*Math.cos(Math.PI*(x-.5)*2))};
let semente=12345;const ruido=()=>{semente=(semente*1103515245+12345)>>>0;return semente/4294967296*2-1};
// filtro passa-faixa simples (2 polos) para o sopro de ar
function faixa(fc,q){let y1=0,y2=0;return (x,f=fc)=>{const w=PI2*f/R,r=Math.exp(-w/(2*q)),y=(1-r)*x+2*r*Math.cos(w)*y1-r*r*y2;y2=y1;y1=y;return y}}

// "vum": em = início (s), dur, tons (f0 -> fm -> f1, Hz), sobe/desce (s), forca, ar (quanto de sopro), brilho (harmônicos)
function vum(b,{em=0,dur,f0,fm=f0,f1=fm,sobe,desce,forca=1,ar=.25,brilho=.3,abre=1.004}){
  let fa=0,fb=0,fc=0;const sopro=faixa(900,1.4);
  for(let n=0,i=Math.round(em*R);i<b.length&&n<dur*R;i++,n++){
    const t=n/R,e=curva(t,dur,sobe,desce);if(!e&&t>0)continue;
    const f=glide(t,dur,f0,fm,f1);fa+=PI2*f/R;fb+=PI2*f*abre/R;fc+=PI2*f*2/R;
    const tom=Math.sin(fa)+.85*Math.sin(fb)+brilho*.45*Math.sin(fc)+brilho*.12*Math.sin(fa*3);
    const vento=sopro(ruido(),Math.min(6000,f*4.5))*3;
    b[i]+=forca*e*(tom*.5+ar*vento);
  }
}
// filtro final, macio (tira o "chiado" de alto-falante pequeno), duas passadas de passa-baixa de 1 polo
function macio(b,fc){const a=1-Math.exp(-PI2*fc/R);for(let k=0;k<2;k++){let y=0;for(let i=0;i<b.length;i++){y+=a*(b[i]-y);b[i]=y}}}

function som(nome,dur,pico,partes,{corte=3200}={}){
  semente=nome.length*7919+nome.charCodeAt(0);
  const b=new Float64Array(Math.round(dur*R));partes.forEach(p=>vum(b,p));macio(b,corte);
  const fim=Math.round(.02*R);for(let i=0;i<fim;i++)b[b.length-1-i]*=.5-.5*Math.cos(Math.PI*i/fim);   // garante o zero no fim
  const ini=Math.round(.004*R);for(let i=0;i<ini;i++)b[i]*=i/ini;
  const m=b.reduce((a,x)=>Math.max(a,Math.abs(x)),0),w=Buffer.alloc(44+b.length*2);w.write('RIFF',0);w.writeUInt32LE(36+b.length*2,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);w.writeUInt32LE(R,24);w.writeUInt32LE(R*2,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(b.length*2,40);
  b.forEach((x,i)=>w.writeInt16LE(Math.round(x/m*pico*32767),44+i*2));fs.writeFileSync(path.join(pasta,nome+'.wav'),w);console.log(nome,Math.round(dur*1000)+' ms',w.length+' bytes')}

// mover: o mais curto e baixinho, um "vum" que sobe um pouco e volta
som('mover',.13,.36,[{dur:.13,f0:170,fm:215,f1:185,sobe:.035,desce:.09,ar:.22,brilho:.35}],{corte:2600});
// aba: um pouco mais largo, sobe mais
som('aba',.2,.4,[{dur:.2,f0:150,fm:240,f1:200,sobe:.06,desce:.13,ar:.3,brilho:.4}],{corte:2800});
// confirmar: sobe e abre, com um segundo tom por cima (uma oitava), ainda macio
som('confirmar',.3,.44,[{dur:.3,f0:160,fm:260,f1:300,sobe:.07,desce:.2,ar:.28,brilho:.45},{em:.06,dur:.24,f0:330,fm:440,f1:470,sobe:.06,desce:.16,forca:.35,ar:.08,brilho:.2}],{corte:3400});
// voltar: o contrário, desce
som('voltar',.26,.4,[{dur:.26,f0:270,fm:200,f1:140,sobe:.05,desce:.18,ar:.28,brilho:.35}],{corte:2600});
// limite: um "vum" grave e curto, quase um sopro
som('limite',.14,.3,[{dur:.14,f0:120,fm:135,f1:105,sobe:.03,desce:.1,ar:.35,brilho:.2}],{corte:2000});
// erro: dois "vuns" graves que descem, com batimento mais lento
som('erro',.36,.4,[{dur:.18,f0:190,fm:175,f1:160,sobe:.04,desce:.12,ar:.25,brilho:.3,abre:1.012},{em:.15,dur:.21,f0:160,fm:140,f1:118,sobe:.04,desce:.16,ar:.25,brilho:.3,abre:1.012}],{corte:2300});
// abertura, no ritmo da animação: 0,30 s o ponto pousa; 0,33 a 0,75 s o L nasce; 0,80 s o nome; 1,30 s a onda.
// O sabre acende (sobe de 0,25 a 0,8 s), fica zumbindo enquanto o nome aparece, ganha um brilho na onda e se apaga devagar.
som('abertura',2.6,.5,[
  {em:.22,dur:2.3,f0:70,fm:118,f1:110,sobe:.55,desce:1.1,forca:1,ar:.3,brilho:.45},
  {em:.3,dur:.55,f0:300,fm:600,f1:420,sobe:.2,desce:.3,forca:.25,ar:.5,brilho:.1},
  {em:.8,dur:1.6,f0:220,fm:222,f1:220,sobe:.18,desce:1,forca:.4,ar:.05,brilho:.25},
  {em:.84,dur:1.4,f0:330,fm:332,f1:330,sobe:.2,desce:.9,forca:.28,ar:.04,brilho:.2},
  {em:1.28,dur:.9,f0:440,fm:560,f1:520,sobe:.2,desce:.6,forca:.22,ar:.35,brilho:.15}
],{corte:3600});
