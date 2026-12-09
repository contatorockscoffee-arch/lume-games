// Seleção em massa dos cards visíveis da Loja ("Selecionar vários" em Filtros ou Opções). A página pode ter até 150 itens.
// Com a seleção ligada, clicar num card marca ou desmarca; desligada, o clique abre o jogo.
(function(){
  const selected=new Set();
  const q=(s,r=document)=>r.querySelector(s);
  let ligada=false;
  function liga(sim){ligada=Boolean(sim);document.body.classList.toggle('selecionando',ligada);const c=q('#selecionarVarios');if(c)c.checked=ligada;if(!ligada)selected.clear();update()}
  const cards=()=>[...document.querySelectorAll('#grid .media-card')];
  function update(){
    const para=q('#lojaPararSelecao');if(para)para.hidden=!ligada;
    for(const card of cards()){
      const on=selected.has(card.dataset.id),mark=card.querySelector('.queue-select');
      if(mark){mark.classList.toggle('active',on);mark.textContent=on?'✓':'';mark.setAttribute('aria-checked',String(on))}
      card.classList.toggle('queue-selected',on);
    }
    const count=q('#selectionCount');if(count)count.textContent=!ligada?'':selected.size+(selected.size===1?' selecionado':' selecionados');
    const baixar=q('#queueSelected');if(baixar){baixar.hidden=!ligada;baixar.disabled=!selected.size;baixar.textContent=selected.size?'Baixar '+selected.size:'Baixar'}
  }
  function addMark(card){
    if(card.querySelector('.queue-select'))return;
    const mark=document.createElement('span');mark.className='queue-select';mark.dataset.queueSelect=card.dataset.id;
    mark.setAttribute('role','checkbox');mark.setAttribute('tabindex','-1');mark.setAttribute('aria-label','Selecionar para a fila');
    card.append(mark);
  }
  function decorate(){
    const visible=new Set(cards().map(card=>card.dataset.id));
    for(const id of selected)if(!visible.has(id))selected.delete(id);
    cards().forEach(addMark);update()
  }
  function primaryFile(item){return (item.files||[]).find(file=>file.source==='original'&&file.size)||item.files?.[0]}
  function marca(id){if(selected.has(id))selected.delete(id);else selected.add(id);update()}
  q('#grid')?.addEventListener('click',event=>{
    const card=ligada&&!event.target.closest('.favorite-toggle')&&event.target.closest('.media-card');if(!card)return;
    event.preventDefault();event.stopPropagation();marca(card.dataset.id);
  },true);
  q('#selecionarVarios')?.addEventListener('change',event=>liga(event.target.checked));
  q('#selectVisible')?.addEventListener('click',()=>{liga(true);cards().forEach(card=>selected.add(card.dataset.id));update();showToast(selected.size+' itens selecionados nesta página.')});
  q('#clearSelection')?.addEventListener('click',()=>{selected.clear();update()});
  q('#queueSelected')?.addEventListener('click',()=>{
    let added=0,missing=0;
    for(const id of selected){const item=state.items.find(candidate=>candidate.id===id),file=item&&primaryFile(item);if(!item||!file){missing++;continue}if(enqueueDesktopDownload(item,file,{quiet:true}))added++}
    liga(false);
    if(added)showToast(added+' item(ns) adicionados à fila'+(missing?' · '+missing+' sem arquivo':'')+'.');
    else showToast(missing?'Os selecionados não têm arquivo direto para baixar.':'Nenhum item novo foi adicionado.');
  });
  const grid=q('#grid');if(grid)new MutationObserver(()=>queueMicrotask(decorate)).observe(grid,{childList:true});
  window.lumeQueueSelection={selected,liga,marca,get ligada(){return ligada},decorate,clear:()=>{selected.clear();update()}};
  queueMicrotask(decorate);update();
})();
