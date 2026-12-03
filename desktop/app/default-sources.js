(function(){
  // Fontes padrão do Lume: catálogo completo do FPKGi-Catalog-Hub.
  // O usuário continua livre para adicionar outros JSON pelo botão "Adicionar".
  const root='https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/';
  const names={PS1:'ps1',PS2:'ps2',PSP:'psp',games:'games',apps:'apps',updates:'updates',
    DLC:'dlc',demos:'demos',homebrew:'homebrew',emulators:'emulators',themes:'themes'};
  const feeds=Object.fromEntries(Object.entries(names).map(([name,file])=>[name,root+file+'.json']));
  feeds['ROMs padrão']='archive-roms.json';
  if(typeof module!=='undefined')module.exports=feeds;
  else globalThis.defaultCatalogFeeds=feeds;
})();
