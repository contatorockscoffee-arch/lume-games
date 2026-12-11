// 2.9.8: filtro "Console" da Loja. Os botões saem dos consoles que EXISTEM na lista carregada (não de uma lista fixa):
// item da lista oficial usa o console marcado na Administração (card.lojaConsole, ex.: 'snes', 'cps1', 'switch');
// os outros usam o console que o app já detecta (catalogPlatforms.classify). Regras puras, testadas em
// test/test-consoles-loja-298.js.
(function(){
  // ids do detector automático (catalog-platforms.js) → os mesmos ids da Administração (admin-catalogo.js)
  const DO_DETECTOR={md:'megadrive',sms:'mastersystem',gg:'gamegear',dc:'dreamcast',gc:'gamecube',n3ds:'3ds',pce:'pcengine',a2600:'atari2600',a5200:'atari5200',a7800:'atari7800',a800:'atari800',neogeo:'arcade'};
  const SEM_CONSOLE=new Set(['','unknown','multi']);
  const ROTULOS={ps4:'PS4',ps5:'PS5',ps3:'PS3',ps2:'PS2',ps1:'PS1',psp:'PSP',vita:'PS Vita',nes:'NES',snes:'SNES',n64:'Nintendo 64',
    gba:'Game Boy Advance',gbc:'Game Boy Color',gb:'Game Boy',nds:'Nintendo DS','3ds':'3DS',megadrive:'Mega Drive',mastersystem:'Master System',
    gamegear:'Game Gear',dreamcast:'Dreamcast',saturn:'Saturn',segacd:'Sega CD',sega32x:'32X',gamecube:'GameCube',wii:'Wii',wiiu:'Wii U',
    switch:'Switch',pcengine:'PC Engine',atari2600:'Atari 2600',atari5200:'Atari 5200',atari7800:'Atari 7800',atari800:'Atari 8-bit',
    ngpc:'Neo Geo Pocket',wonderswan:'WonderSwan',arcade:'Arcade',neogeo:'Neo Geo',cps1:'CPS1',cps2:'CPS2',cps3:'CPS3',dos:'DOS',pc:'PC',
    xbox:'Xbox',x360:'Xbox 360',xone:'Xbox One',xs:'Xbox Series'};
  const normal=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  // Console do item: o da Administração vence; sem ele, o detectado (o primeiro). '' = sem console conhecido.
  function consoleDoItem(item,deteccao){
    const dono=normal(item&&item.lojaConsole);
    if(dono)return dono;
    const p=normal(((deteccao&&deteccao.platforms)||[])[0]);
    if(SEM_CONSOLE.has(p))return '';
    return DO_DETECTOR[p]||p;
  }
  // Nome do botão: conhecido pelo nome bonito; desconhecido curto/com número em maiúsculas (CPS1), senão "Capitalizado".
  function rotulo(id){
    if(ROTULOS[id])return ROTULOS[id];
    const s=String(id||'');
    return s.length<=4||/\d/.test(s)?s.toUpperCase():s.charAt(0).toUpperCase()+s.slice(1);
  }
  // Botões da seção: [[id, rótulo, quantos]], do console com mais itens para o com menos (empate: nome).
  // chaveDe(item) junta itens do mesmo card (um card conta uma vez por console).
  function botoes(itens,consoleDe,chaveDe){
    const vistos=new Map();
    for(const item of itens){
      const c=consoleDe(item);if(!c)continue;
      if(!vistos.has(c))vistos.set(c,new Set());
      vistos.get(c).add(chaveDe?chaveDe(item):item);
    }
    return [...vistos].map(([id,s])=>[id,rotulo(id),s.size]).sort((a,b)=>b[2]-a[2]||a[1].localeCompare(b[1],'pt-BR'));
  }
  // Escolha que vale agora: a guardada, se ainda existe na seção; senão Todos.
  const escolhaValida=(escolha,lista)=>escolha&&escolha!=='todos'&&lista.some(([id])=>id===escolha)?escolha:'todos';
  // 3.4.1: id do console a partir de um texto qualquer ('megadrive', 'SNES', 'Super Nintendo', 'Mega Drive'):
  // id da Administração/lista de ROMs quando já é um; senão o do detector. '' = não reconhecido.
  function idConsole(texto,acha=globalThis.catalogPlatforms?.findPlatforms){
    const n=normal(texto);if(!n)return '';
    if(ROTULOS[n])return n;
    return consoleDoItem({},{platforms:acha?acha([String(texto)]):[]});
  }
  const api={consoleDoItem,rotulo,botoes,escolhaValida,idConsole};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.lumeConsolesLoja=api;
})();
