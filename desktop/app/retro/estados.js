// 2.9.5: vários espaços de "Salvar estado" por jogo, iguais ao PS4 (ps4/SDL2/lume_estados.h).
// Espaço 1 é o arquivo de sempre (<jogo>.state): o estado salvo antes desta versão continua valendo.
// Espaços 2..SLOTS: <jogo>.state2, <jogo>.state3... (nome do RetroArch). Miniatura: <arquivo do estado>.png.
// Funciona como <script> (window.lumeEstados) e no Node (retro.js e testes).
(function(root){
  const SLOTS=9;
  const slotOk=n=>Number.isInteger(n)&&n>=1&&n<=SLOTS;
  const slotOf=v=>{const n=Number(v);return slotOk(n)?n:1};
  const stateName=(base,slot)=>{const n=slotOf(slot);return base+(n===1?'.state':'.state'+n)};
  const thumbName=(base,slot)=>stateName(base,slot)+'.png';
  const two=n=>String(n).padStart(2,'0');
  // time: ms (Date.now) ou 0 = vazio.
  function label(slot,time){
    if(!time)return 'Espaço '+slotOf(slot)+' · vazio';
    const d=new Date(time);
    return 'Espaço '+slotOf(slot)+' · '+two(d.getDate())+'/'+two(d.getMonth()+1)+'/'+d.getFullYear()+' '+two(d.getHours())+':'+two(d.getMinutes());
  }
  const api={SLOTS,slotOk,slotOf,stateName,thumbName,label};
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.lumeEstados=api;
})(typeof window==='object'?window:null);
