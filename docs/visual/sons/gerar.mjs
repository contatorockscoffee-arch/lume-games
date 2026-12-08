// Sons do menu do Lume, feitos por conta (nada copiado). Uso: node docs/visual/sons/gerar.mjs
// 48 kHz, 16 bits, mono: servem no Desktop, no PS4 e no Bartop. Começam e terminam em zero, sem estalo.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const R=48000,pasta=path.dirname(fileURLToPath(import.meta.url)),PI2=Math.PI*2;
// nota: f0 -> f1 (Hz), início, ataque, queda (s), força e quanto de harmônico suave
const nota=(b,{f0,f1=f0,em=0,ataque=.003,queda,forca,brilho=.18})=>{let fase=0;for(let i=Math.round(em*R),n=0;i<b.length;i++,n++){const t=n/R,f=f1+(f0-f1)*Math.exp(-t/.018);fase+=PI2*f/R;
  const e=Math.min(1,t/ataque)*Math.exp(-t/queda);b[i]+=forca*e*(Math.sin(fase)+brilho*Math.exp(-t/(queda*.4))*Math.sin(2*fase)+brilho*.35*Math.exp(-t/(queda*.2))*Math.sin(3.01*fase))}};
const som=(nome,dur,pico,notas)=>{const b=new Float64Array(Math.round(dur*R));notas.forEach(n=>nota(b,n));const fim=Math.round(.012*R);for(let i=0;i<fim;i++)b[b.length-1-i]*=i/fim;
  const m=b.reduce((a,x)=>Math.max(a,Math.abs(x)),0),w=Buffer.alloc(44+b.length*2);w.write('RIFF',0);w.writeUInt32LE(36+b.length*2,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);w.writeUInt32LE(R,24);w.writeUInt32LE(R*2,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(b.length*2,40);
  b.forEach((x,i)=>w.writeInt16LE(Math.round(x/m*pico*32767),44+i*2));fs.writeFileSync(path.join(pasta,nome+'.wav'),w);console.log(nome,Math.round(dur*1000)+' ms',w.length+' bytes')};
som('mover',.11,.42,[{f0:980,f1:660,queda:.022,forca:1},{f0:240,f1:165,queda:.03,forca:.55,brilho:0}]);
som('aba',.2,.45,[{f0:520,f1:494,queda:.045,forca:.8},{f0:760,f1:740,em:.035,queda:.05,forca:.6}]);
som('confirmar',.36,.5,[{f0:587,queda:.07,forca:.8},{f0:880,em:.055,queda:.1,forca:.9},{f0:1760,em:.055,queda:.05,forca:.12,brilho:0}]);
som('voltar',.26,.45,[{f0:659,queda:.05,forca:.8},{f0:440,em:.05,queda:.07,forca:.8}]);
som('limite',.12,.34,[{f0:200,f1:140,queda:.03,forca:1,brilho:.05}]);
som('erro',.34,.45,[{f0:311,queda:.06,forca:.9},{f0:262,em:.11,queda:.08,forca:.9}]);
// abertura, no ritmo da animação: 0,30 s o ponto pousa; 0,33 a 0,75 s o L nasce (notas subindo); 0,80 s o nome; 1,30 s a onda
som('abertura',2.6,.55,[{f0:1500,f1:420,em:.02,ataque:.22,queda:.05,forca:.1,brilho:0},{f0:150,f1:62,em:.3,queda:.16,forca:1,brilho:.05},{f0:880,em:.3,queda:.12,forca:.4},
  {f0:294,em:.38,ataque:.01,queda:.12,forca:.28},{f0:440,em:.49,ataque:.01,queda:.12,forca:.3},{f0:587,em:.6,ataque:.01,queda:.14,forca:.32},{f0:740,em:.7,ataque:.01,queda:.16,forca:.32},
  {f0:147,em:.8,ataque:.04,queda:.75,forca:.55,brilho:.12},{f0:294,em:.8,ataque:.03,queda:.7,forca:.4},{f0:440,em:.82,ataque:.03,queda:.65,forca:.36},{f0:740,em:.84,ataque:.03,queda:.55,forca:.3},{f0:1175,em:.88,ataque:.02,queda:.4,forca:.2},
  {f0:1760,em:1.3,ataque:.12,queda:.35,forca:.1,brilho:0},{f0:2349,em:1.36,ataque:.12,queda:.3,forca:.07,brilho:0}]);
