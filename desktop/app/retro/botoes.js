// 2.9.5: botões do controle nos núcleos do Lume (EmulatorJS), iguais ao PS4 (ps4/SDL2/lume_botoes.h).
// Cada função do jogo (B, A, Y, X, L, R, L2, R2, L3, R3, Start, Select) pode ir para qualquer botão do controle.
// Camadas: padrão do Lume < "todos os consoles" (geral) < um console. "Restaurar padrão" apaga a camada.
// Fica salvo em config.json (retro.js: retro-buttons-get/set), então vale entre aberturas e nas Configurações.
// Funciona como <script> (window.lumeBotoes) e no Node (require), para o processo principal e os testes.
(function(root){
  // ejs = índice da função no mapa de controles do EmulatorJS (o mesmo id do libretro).
  const FUNCS=[
    {id:'B',ejs:0,name:'B (embaixo)'},{id:'A',ejs:8,name:'A (direita)'},{id:'Y',ejs:1,name:'Y (esquerda)'},{id:'X',ejs:9,name:'X (em cima)'},
    {id:'L',ejs:10,name:'L'},{id:'R',ejs:11,name:'R'},{id:'L2',ejs:12,name:'L2'},{id:'R2',ejs:13,name:'R2'},
    {id:'L3',ejs:14,name:'L3'},{id:'R3',ejs:15,name:'R3'},{id:'START',ejs:3,name:'Start'},{id:'SELECT',ejs:2,name:'Select'}
  ];
  // Botões físicos com os nomes que o EmulatorJS dá a eles (src/gamepad.js), em ordem de troca.
  const PHYS=[
    ['BUTTON_1','Cruz / A (embaixo)'],['BUTTON_2','Bola / B (direita)'],['BUTTON_3','Quadrado / X (esquerda)'],['BUTTON_4','Triângulo / Y (em cima)'],
    ['LEFT_TOP_SHOULDER','L1 / LB'],['RIGHT_TOP_SHOULDER','R1 / RB'],['LEFT_BOTTOM_SHOULDER','L2 / LT'],['RIGHT_BOTTOM_SHOULDER','R2 / RT'],
    ['LEFT_STICK','L3 (aperta o analógico esquerdo)'],['RIGHT_STICK','R3 (aperta o analógico direito)'],['START','Options / Start'],['SELECT','Share / Select'],['','Nenhum']
  ];
  const PHYS_IDS=PHYS.map(p=>p[0]);
  const physName=id=>(PHYS.find(p=>p[0]===id)||PHYS[PHYS.length-1])[1];
  // Padrão = o que o EmulatorJS sempre usou no Lume (nada muda para quem não configurar).
  const DEFAULT=Object.freeze({B:'BUTTON_2',A:'BUTTON_1',Y:'BUTTON_4',X:'BUTTON_3',L:'LEFT_TOP_SHOULDER',R:'RIGHT_TOP_SHOULDER',
    L2:'LEFT_BOTTOM_SHOULDER',R2:'RIGHT_BOTTOM_SHOULDER',L3:'LEFT_STICK',R3:'RIGHT_STICK',START:'START',SELECT:'SELECT'});
  const CROSS='BUTTON_1',CIRCLE='BUTTON_2';
  const conKey=c=>String(c||'').toLowerCase().replace(/[^a-z0-9_-]/g,'').slice(0,40);
  const isGeral=c=>!c||c==='geral';

  function cleanLayer(layer){
    if(!layer||typeof layer!=='object')return null;
    const out={};let any=false;
    for(const f of FUNCS){const v=layer[f.id];if(typeof v==='string'&&PHYS_IDS.includes(v)){out[f.id]=v;any=true}}
    return any?{...DEFAULT,...out}:null;
  }
  // O que veio do disco ou da tela: só funções e botões conhecidos.
  function sanitize(data){
    const out={geral:null,consoles:{}};
    if(!data||typeof data!=='object')return out;
    out.geral=cleanLayer(data.geral);
    if(data.consoles&&typeof data.consoles==='object')for(const [k,v] of Object.entries(data.consoles).slice(0,200)){const key=conKey(k),l=cleanLayer(v);if(key&&l)out.consoles[key]=l}
    return out;
  }
  const hasLayer=(data,consoleId)=>isGeral(consoleId)?Boolean(data?.geral):Boolean(data?.consoles?.[conKey(consoleId)]);
  // Vale algo diferente do padrão de fábrica do EmulatorJS para este console?
  const custom=(data,consoleId)=>Boolean(data?.geral||data?.consoles?.[conKey(consoleId)]);
  function effective(data,consoleId){
    const d=data||{};
    return {...DEFAULT,...(d.geral||{}),...(isGeral(consoleId)?{}:(d.consoles?.[conKey(consoleId)]||{}))};
  }
  // Devolve um novo objeto (não mexe no que recebeu). A camada nova parte do que valia antes dela.
  function withLayer(data,consoleId,change){
    const d=sanitize(data);
    const layer={...effective(d,consoleId)};change(layer);
    if(isGeral(consoleId))d.geral=layer;else d.consoles[conKey(consoleId)]=layer;
    return d;
  }
  const set=(data,consoleId,func,phys)=>FUNCS.some(f=>f.id===func)&&PHYS_IDS.includes(phys)?withLayer(data,consoleId,l=>{l[func]=phys}):sanitize(data);
  function cycle(data,consoleId,func,step){
    const cur=PHYS_IDS.indexOf(effective(data,consoleId)[func]);
    return set(data,consoleId,func,PHYS_IDS[((Math.max(0,cur)+(step<0?-1:1))%PHYS_IDS.length+PHYS_IDS.length)%PHYS_IDS.length]);
  }
  // Troca entre si as funções de dois botões (o pedido mais comum: Cruz e Bola).
  const swap=(data,consoleId,a=CROSS,b=CIRCLE)=>withLayer(data,consoleId,l=>{for(const f of FUNCS){if(l[f.id]===a)l[f.id]=b;else if(l[f.id]===b)l[f.id]=a}});
  function reset(data,consoleId){
    const d=sanitize(data);
    if(isGeral(consoleId))d.geral=null;else delete d.consoles[conKey(consoleId)];
    return d;
  }
  // Outra função no mesmo botão (aviso na tela); '' = nenhuma.
  function conflict(map,func){
    const v=map?.[func];if(!v)return '';
    return FUNCS.find(f=>f.id!==func&&map[f.id]===v)?.id||'';
  }
  // Põe o mapa nos controles do EmulatorJS (jogadores 1 a 4). As teclas do teclado (value) ficam como estão.
  function applyToControls(controls,map){
    if(!controls||typeof controls!=='object')return controls;
    for(let p=0;p<4;p++){
      const pl=controls[p]=controls[p]||{};
      for(const f of FUNCS){pl[f.ejs]={...(pl[f.ejs]||{}),value2:map[f.id]||''}}
    }
    return controls;
  }
  const api={FUNCS,PHYS,DEFAULT,CROSS,CIRCLE,physName,sanitize,hasLayer,custom,effective,set,cycle,swap,reset,conflict,applyToControls,conKey};
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.lumeBotoes=api;
})(typeof window==='object'?window:null);
