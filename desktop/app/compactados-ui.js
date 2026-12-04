// 2.9.7: no painel de um item da Loja de compactados aparece "Extrair ao terminar o download".
// A caixa começa como a preferência geral (Configurações › Extrair arquivos automaticamente) e vale para o
// download que sair deste painel (botão principal, lista de arquivos ou opções do grupo).
// Quem lê: lumeDeveExtrair (download direto em catalog-tools.js e torrent em app.js).
(function(){
  const C=window.lumeCompactados;
  if(!C||typeof openDetails!=='function')return;
  const $=(s,r=document)=>r.querySelector(s);
  const kindOf=item=>{try{return (typeof platformOf==='function'?platformOf(item):catalogPlatforms.classify(item)).kind||'game'}catch{return 'game'}};
  // ROMs ficam fora: o emulador abre o .zip/.7z direto e a biblioteca de ROMs guarda o arquivo como veio.
  const ehDaLojaCompactados=item=>Boolean(item)&&item.type!=='filmes'&&kindOf(item)!=='rom'&&C.ehCompactado(item);
  const padrao=()=>typeof preferences==='undefined'||preferences.autoExtract!==false;
  let escolha=null;            // {extrair} enquanto o painel está aberto (e no clique que o fecha)

  const base=openDetails;
  openDetails=function(id){
    base(id);
    escolha=null;
    const item=state.items.find(candidate=>candidate.id===id);
    const box=$('#detailsContent');
    if(!box||!ehDaLojaCompactados(item))return;
    escolha={extrair:padrao()};
    const label=document.createElement('label');
    label.className='settings-check extrair-opcao';
    const input=document.createElement('input');
    input.type='checkbox';input.className='focusable';input.checked=escolha.extrair;
    input.addEventListener('change',()=>{if(escolha)escolha.extrair=input.checked});
    label.append(input,' Extrair ao terminar o download');
    const hint=document.createElement('span');hint.className='item-count';
    hint.textContent=' (zip, 7z, rar; a pasta "Extraído" fica ao lado do download)';
    label.append(hint);
    const actions=$('.details-actions',box);
    if(actions)actions.after(label);else box.append(label);
  };
  // O clique em Baixar fecha o painel e chama downloadDesktop na mesma hora; o evento close vem depois.
  document.getElementById('detailsDialog')?.addEventListener('close',()=>setTimeout(()=>{escolha=null},0));

  // true/false = extrair este download. Fora do painel (fila em lote, retomada) vale a preferência geral.
  window.lumeDeveExtrair=function(item,file){
    const quer=escolha?escolha.extrair:padrao();
    if(!quer)return false;
    const magnet=/^magnet:\?/i.test(String(file?.url||''));
    // Torrent só extrai item da Loja de compactados (PKG e ROM por torrent ficam como vieram).
    return magnet?ehDaLojaCompactados(item):true;
  };
  window.lumeCompactadosUi={ehDaLojaCompactados,get escolha(){return escolha}};
})();
